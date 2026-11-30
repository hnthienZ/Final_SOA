'use strict';

/**
 * Logger JSON một dòng (structured logging) để dễ lọc bằng `docker compose logs`.
 * Mỗi bản ghi luôn có thời gian, mức độ, tên service và thông điệp.
 */
function createLogger(service) {
  const write = (level, message, meta = {}) => {
    const entry = { time: new Date().toISOString(), level, service, message, ...meta };
    const line = JSON.stringify(entry);
    if (level === 'error' || level === 'warn') console.error(line);
    else console.log(line);
  };

  return {
    info: (message, meta) => write('info', message, meta),
    warn: (message, meta) => write('warn', message, meta),
    error: (message, meta) => write('error', message, meta),
    debug: (message, meta) => {
      if (process.env.LOG_LEVEL === 'debug') write('debug', message, meta);
    },
  };
}

module.exports = { createLogger };
