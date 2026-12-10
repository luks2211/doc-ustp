// Shared MySQL pool. Serverless functions are short-lived, so keep the pool tiny.
const mysql = require('mysql2/promise');

let pool;
function connectionConfig() {
  const ssl = process.env.DB_SSL === 'false' ? undefined : { rejectUnauthorized: true };
  if (process.env.MYSQL_URL) {
    let url;
    try {
      url = new URL(process.env.MYSQL_URL);
    } catch {
      throw new Error('MYSQL_URL must be a valid public MySQL connection URL.');
    }
    if (!['mysql:', 'mysql2:'].includes(url.protocol)) {
      throw new Error('MYSQL_URL must use the mysql:// protocol.');
    }
    if (!url.hostname || !url.username || !url.password || !url.pathname.slice(1)) {
      throw new Error('MYSQL_URL must include a host, user, password, and database.');
    }
    return {
      host: url.hostname,
      port: Number(url.port || 3306),
      user: decodeURIComponent(url.username),
      password: decodeURIComponent(url.password),
      database: decodeURIComponent(url.pathname.slice(1)),
      ssl,
    };
  }

  const required = ['DB_HOST', 'DB_USER', 'DB_PASSWORD', 'DB_NAME'];
  const missing = required.filter((name) => !process.env[name]);
  if (missing.length) {
    throw new Error(`Configure MYSQL_URL or all required database settings: ${missing.join(', ')}.`);
  }
  const port = Number(process.env.DB_PORT || 3306);
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    throw new Error('DB_PORT must be a valid TCP port.');
  }
  return {
    host: process.env.DB_HOST,
    port,
    user: process.env.DB_USER,
    password: process.env.DB_PASSWORD,
    database: process.env.DB_NAME,
    ssl,
  };
}

function getPool() {
  if (!pool) {
    pool = mysql.createPool({
      ...connectionConfig(),
      waitForConnections: true,
      connectionLimit: 3,
      dateStrings: true,
      connectTimeout: 10000,
    });
  }
  return pool;
}
module.exports = { getPool };
