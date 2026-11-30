'use strict';

/**
 * Event bus trên RabbitMQ.
 *  - Exchange `fashion.events` kiểu topic, durable; routing key dạng `order.confirmed`.
 *  - Mỗi consumer có queue durable riêng (competing consumers nếu scale nhiều replica).
 *  - Lỗi xử lý → retry tối đa MAX_RETRIES lần (header x-retry-count), sau đó chuyển vào DLQ.
 *  - Publisher dùng confirm channel: chỉ coi là gửi thành công khi broker xác nhận.
 */
const amqp = require.main.require('amqplib');

const EXCHANGE = 'fashion.events';
const DLX = 'fashion.events.dlx';
const DLQ = 'fashion.events.dlq';
const MAX_RETRIES = Number(process.env.EVENT_MAX_RETRIES || 5);

function createBus({ url, log, metrics }) {
  const published = metrics.counter('fashion_events_published_total', 'Số sự kiện đã publish lên RabbitMQ');
  const consumed = metrics.counter('fashion_events_consumed_total', 'Số sự kiện đã xử lý theo kết quả');
  const subscriptions = [];
  let connection = null;
  let publishChannel = null;
  let connecting = null;
  let closed = false;

  async function setupTopology(channel) {
    await channel.assertExchange(EXCHANGE, 'topic', { durable: true });
    await channel.assertExchange(DLX, 'fanout', { durable: true });
    await channel.assertQueue(DLQ, { durable: true });
    await channel.bindQueue(DLQ, DLX, '');
  }

  async function startSubscription(sub) {
    const channel = await connection.createChannel();
    await setupTopology(channel);
    await channel.assertQueue(sub.queue, { durable: true, deadLetterExchange: DLX });
    for (const key of sub.keys) await channel.bindQueue(sub.queue, EXCHANGE, key);
    await channel.prefetch(sub.prefetch || 1);
    await channel.consume(sub.queue, async (message) => {
      if (!message) return;
      const retries = Number(message.properties.headers?.['x-retry-count'] || 0);
      const routingKey = message.properties.headers?.['x-original-routing-key'] || message.fields.routingKey;
      let event;
      try {
        event = JSON.parse(message.content.toString());
      } catch {
        log.error('discarding malformed event', { queue: sub.queue });
        consumed.inc({ queue: sub.queue, event: 'malformed', result: 'dead_letter' });
        channel.nack(message, false, false);
        return;
      }
      try {
        await sub.handler(event, { routingKey, retries });
        consumed.inc({ queue: sub.queue, event: event.event || routingKey, result: 'success' });
        channel.ack(message);
      } catch (error) {
        if (retries < MAX_RETRIES) {
          log.warn('event handler failed, scheduling retry', { queue: sub.queue, event: event.event, eventId: event.eventId, retries, error: error.message });
          consumed.inc({ queue: sub.queue, event: event.event || routingKey, result: 'retry' });
          await new Promise((resolve) => setTimeout(resolve, 1000 * (retries + 1)));
          channel.sendToQueue(sub.queue, message.content, {
            persistent: true,
            contentType: 'application/json',
            headers: { 'x-retry-count': retries + 1, 'x-original-routing-key': routingKey },
          });
          channel.ack(message);
        } else {
          log.error('event moved to dead-letter queue', { queue: sub.queue, event: event.event, eventId: event.eventId, error: error.message });
          consumed.inc({ queue: sub.queue, event: event.event || routingKey, result: 'dead_letter' });
          channel.nack(message, false, false);
        }
      }
    });
    log.info('subscribed', { queue: sub.queue, keys: sub.keys });
  }

  async function connect() {
    if (connection) return;
    if (connecting) return connecting;
    connecting = (async () => {
      for (;;) {
        try {
          const conn = await amqp.connect(url);
          conn.on('error', (error) => log.warn('rabbitmq connection error', { error: error.message }));
          conn.on('close', () => {
            connection = null;
            publishChannel = null;
            if (!closed) {
              log.warn('rabbitmq connection closed, reconnecting');
              setTimeout(() => connect().catch(() => {}), 2000);
            }
          });
          connection = conn;
          publishChannel = await conn.createConfirmChannel();
          await setupTopology(publishChannel);
          for (const sub of subscriptions) await startSubscription(sub);
          log.info('rabbitmq connected');
          return;
        } catch (error) {
          connection = null;
          log.warn('rabbitmq not ready, retrying', { error: error.message });
          await new Promise((resolve) => setTimeout(resolve, 2500));
        }
      }
    })();
    try {
      await connecting;
    } finally {
      connecting = null;
    }
  }

  /** Publish một sự kiện; trả về promise resolve khi broker confirm. */
  function publish(routingKey, event) {
    return new Promise((resolve, reject) => {
      if (!publishChannel) return reject(new Error('RabbitMQ chưa sẵn sàng'));
      publishChannel.publish(
        EXCHANGE,
        routingKey,
        Buffer.from(JSON.stringify(event)),
        { persistent: true, contentType: 'application/json', messageId: event.eventId, type: routingKey },
        (error) => {
          if (error) return reject(error);
          published.inc({ event: routingKey });
          return resolve();
        },
      );
    });
  }

  /** Đăng ký consumer; nếu đã kết nối thì bắt đầu ngay, nếu chưa sẽ chạy khi kết nối. */
  async function subscribe(queue, keys, handler, options = {}) {
    const sub = { queue, keys, handler, ...options };
    subscriptions.push(sub);
    if (connection) await startSubscription(sub);
  }

  return {
    connect,
    publish,
    subscribe,
    isConnected: () => Boolean(publishChannel),
    close: async () => {
      closed = true;
      await connection?.close().catch(() => {});
    },
  };
}

module.exports = { createBus, EXCHANGE, DLQ };
