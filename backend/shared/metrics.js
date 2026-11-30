'use strict';

/**
 * Bộ thu thập metrics định dạng Prometheus, không phụ thuộc thư viện ngoài.
 *  - HTTP: fashion_http_requests_total, fashion_http_request_duration_seconds (histogram)
 *  - Process: uptime, RSS memory, heap, event loop lag
 *  - Nghiệp vụ: mỗi service tự đăng ký counter/gauge (đơn hàng, thanh toán, email, sự kiện…)
 */
const HTTP_BUCKETS = [0.005, 0.01, 0.025, 0.05, 0.1, 0.25, 0.5, 1, 2.5, 5];

const escapeLabel = (value) => String(value).replace(/\\/g, '\\\\').replace(/"/g, '\\"').replace(/\n/g, ' ');
const formatLabels = (labels) => {
  const entries = Object.entries(labels);
  if (!entries.length) return '';
  return `{${entries.map(([k, v]) => `${k}="${escapeLabel(v)}"`).join(',')}}`;
};

class Registry {
  constructor(service) {
    this.service = service;
    this.metrics = new Map();
  }

  register(type, name, help) {
    if (!this.metrics.has(name)) this.metrics.set(name, { type, name, help, series: new Map() });
    return this.metrics.get(name);
  }

  counter(name, help) {
    const metric = this.register('counter', name, help);
    return {
      inc: (labels = {}, value = 1) => {
        const full = { service: this.service, ...labels };
        const key = JSON.stringify(full);
        const current = metric.series.get(key) || { labels: full, value: 0 };
        current.value += value;
        metric.series.set(key, current);
      },
    };
  }

  gauge(name, help) {
    const metric = this.register('gauge', name, help);
    return {
      set: (labels = {}, value = 0) => {
        const full = { service: this.service, ...labels };
        metric.series.set(JSON.stringify(full), { labels: full, value });
      },
    };
  }

  histogram(name, help, buckets = HTTP_BUCKETS) {
    const metric = this.register('histogram', name, help);
    metric.buckets = buckets;
    return {
      observe: (labels = {}, seconds) => {
        const full = { service: this.service, ...labels };
        const key = JSON.stringify(full);
        let current = metric.series.get(key);
        if (!current) {
          current = { labels: full, count: 0, sum: 0, buckets: buckets.map(() => 0) };
          metric.series.set(key, current);
        }
        current.count += 1;
        current.sum += seconds;
        buckets.forEach((le, i) => {
          if (seconds <= le) current.buckets[i] += 1;
        });
      },
    };
  }

  render() {
    const lines = [];
    for (const metric of this.metrics.values()) {
      lines.push(`# HELP ${metric.name} ${metric.help}`, `# TYPE ${metric.name} ${metric.type}`);
      for (const s of metric.series.values()) {
        if (metric.type !== 'histogram') {
          lines.push(`${metric.name}${formatLabels(s.labels)} ${s.value}`);
          continue;
        }
        metric.buckets.forEach((le, i) => {
          lines.push(`${metric.name}_bucket${formatLabels({ ...s.labels, le })} ${s.buckets[i]}`);
        });
        lines.push(`${metric.name}_bucket${formatLabels({ ...s.labels, le: '+Inf' })} ${s.count}`);
        lines.push(`${metric.name}_sum${formatLabels(s.labels)} ${s.sum}`);
        lines.push(`${metric.name}_count${formatLabels(s.labels)} ${s.count}`);
      }
    }
    return `${lines.join('\n')}\n`;
  }
}

/** Chuẩn hoá route để tránh bùng nổ label (ObjectId, UUID, số → :id). */
function normalizeRoute(path) {
  return String(path || '/')
    .replace(/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/gi, ':id')
    .replace(/[0-9a-f]{24}/gi, ':id')
    .replace(/\/\d+(?=\/|$)/g, '/:id');
}

function createMetrics(service) {
  const registry = new Registry(service);
  const requests = registry.counter('fashion_http_requests_total', 'Tổng số HTTP request');
  const duration = registry.histogram('fashion_http_request_duration_seconds', 'Thời gian xử lý HTTP request (giây)');
  const active = registry.gauge('fashion_http_active_requests', 'Số request đang xử lý');
  const uptime = registry.gauge('fashion_process_uptime_seconds', 'Thời gian chạy của process (giây)');
  const rss = registry.gauge('fashion_process_resident_memory_bytes', 'Bộ nhớ RSS (bytes)');
  const heap = registry.gauge('fashion_process_heap_used_bytes', 'Heap đang dùng (bytes)');
  const lag = registry.gauge('fashion_event_loop_lag_seconds', 'Độ trễ event loop (giây)');
  let inFlight = 0;
  let lastLag = 0;

  // Đo event loop lag mỗi giây: độ trễ của setTimeout so với kỳ vọng.
  const timer = setInterval(() => {
    const started = process.hrtime.bigint();
    setImmediate(() => {
      lastLag = Number(process.hrtime.bigint() - started) / 1e9;
    });
  }, 1000);
  timer.unref();

  const middleware = (req, res, next) => {
    if (req.path === '/metrics') return next();
    inFlight += 1;
    const started = process.hrtime.bigint();
    res.on('finish', () => {
      inFlight -= 1;
      const route = req.route ? normalizeRoute(req.baseUrl + req.route.path) : req.metricsRoute || 'unmatched';
      const labels = { method: req.method, route, status: String(res.statusCode) };
      requests.inc(labels);
      duration.observe(labels, Number(process.hrtime.bigint() - started) / 1e9);
    });
    return next();
  };

  const handler = (_req, res) => {
    active.set({}, inFlight);
    uptime.set({}, process.uptime());
    const memory = process.memoryUsage();
    rss.set({}, memory.rss);
    heap.set({}, memory.heapUsed);
    lag.set({}, lastLag);
    res.type('text/plain; version=0.0.4; charset=utf-8').send(registry.render());
  };

  return { registry, middleware, handler, normalizeRoute };
}

module.exports = { createMetrics, normalizeRoute };
