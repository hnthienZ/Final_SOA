'use strict';

/**
 * Transactional Outbox + Idempotent Consumer cho các service dùng PostgreSQL.
 *
 * Producer ghi thay đổi nghiệp vụ và bản ghi outbox trong CÙNG một transaction, sau đó
 * dispatcher nền đọc outbox và publish lên RabbitMQ → không mất sự kiện khi broker tạm chết.
 * Consumer ghi `processed_events` trong cùng transaction với thay đổi dữ liệu → nhận lại
 * message (at-least-once) cũng không áp dụng hai lần.
 */
const { randomUUID } = require('crypto');

const OUTBOX_DDL = `
  CREATE TABLE IF NOT EXISTS outbox (
    id           BIGSERIAL PRIMARY KEY,
    event_id     UUID UNIQUE NOT NULL,
    routing_key  TEXT NOT NULL,
    payload      JSONB NOT NULL,
    created_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
    published_at TIMESTAMPTZ,
    attempts     INT NOT NULL DEFAULT 0,
    last_error   TEXT
  );
  CREATE INDEX IF NOT EXISTS outbox_unpublished_idx ON outbox (id) WHERE published_at IS NULL;
  CREATE TABLE IF NOT EXISTS processed_events (
    event_id     TEXT NOT NULL,
    consumer     TEXT NOT NULL,
    processed_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    PRIMARY KEY (event_id, consumer)
  );
`;

/** Tạo payload sự kiện chuẩn (eventId, event, occurredAt + dữ liệu nghiệp vụ). */
function buildEvent(routingKey, data) {
  return { eventId: randomUUID(), event: routingKey, occurredAt: new Date().toISOString(), ...data };
}

/** Ghi sự kiện vào outbox bằng client đang trong transaction. */
async function enqueueEvent(client, routingKey, data) {
  const event = buildEvent(routingKey, data);
  await client.query('INSERT INTO outbox (event_id, routing_key, payload) VALUES ($1, $2, $3)', [
    event.eventId,
    routingKey,
    JSON.stringify(event),
  ]);
  return event;
}

/** Vòng lặp nền publish outbox theo thứ tự id; giữ thứ tự sự kiện của cùng một service. */
function startOutboxDispatcher({ pool, bus, log, intervalMs = 500 }) {
  let running = false;
  const tick = async () => {
    if (running || !bus.isConnected()) return;
    running = true;
    try {
      for (;;) {
        const { rows } = await pool.query(
          'SELECT id, routing_key, payload FROM outbox WHERE published_at IS NULL ORDER BY id LIMIT 50',
        );
        if (!rows.length) break;
        for (const row of rows) {
          try {
            await bus.publish(row.routing_key, row.payload);
            await pool.query('UPDATE outbox SET published_at = now(), attempts = attempts + 1 WHERE id = $1', [row.id]);
          } catch (error) {
            await pool.query('UPDATE outbox SET attempts = attempts + 1, last_error = $2 WHERE id = $1', [row.id, error.message]);
            throw error; // dừng lượt này để giữ thứ tự, thử lại ở tick sau
          }
        }
      }
    } catch (error) {
      log.warn('outbox dispatch paused', { error: error.message });
    } finally {
      running = false;
    }
  };
  const timer = setInterval(tick, intervalMs);
  timer.unref?.();
  return () => clearInterval(timer);
}

/**
 * Chạy `work(client)` đúng một lần cho mỗi (eventId, consumer) trong một transaction.
 * Trả về false nếu sự kiện đã được xử lý trước đó.
 */
async function processOnce(pool, consumer, eventId, work) {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const inserted = await client.query(
      'INSERT INTO processed_events (event_id, consumer) VALUES ($1, $2) ON CONFLICT DO NOTHING',
      [String(eventId), consumer],
    );
    if (!inserted.rowCount) {
      await client.query('ROLLBACK');
      return false;
    }
    await work(client);
    await client.query('COMMIT');
    return true;
  } catch (error) {
    await client.query('ROLLBACK').catch(() => {});
    throw error;
  } finally {
    client.release();
  }
}

/** Tiện ích chạy transaction. */
async function withTransaction(pool, work) {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const result = await work(client);
    await client.query('COMMIT');
    return result;
  } catch (error) {
    await client.query('ROLLBACK').catch(() => {});
    throw error;
  } finally {
    client.release();
  }
}

module.exports = { OUTBOX_DDL, buildEvent, enqueueEvent, startOutboxDispatcher, processOnce, withTransaction };
