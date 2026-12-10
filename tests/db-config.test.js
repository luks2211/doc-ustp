import { test } from "node:test";
import assert from "node:assert/strict";
import { getPool } from "../api/_db.js";

test("public MySQL URLs enable TLS by default", async () => {
  const previous = {
    MYSQL_URL: process.env.MYSQL_URL,
    DB_SSL: process.env.DB_SSL,
  };
  process.env.MYSQL_URL = "mysql://test_user:test_password@localhost:3306/test_db";
  delete process.env.DB_SSL;

  const pool = getPool();
  try {
    const config = pool.pool.config.connectionConfig;
    assert.equal(config.host, "localhost");
    assert.equal(config.database, "test_db");
    assert.deepEqual(config.ssl, { rejectUnauthorized: true });
  } finally {
    await pool.end();
    if (previous.MYSQL_URL === undefined) delete process.env.MYSQL_URL;
    else process.env.MYSQL_URL = previous.MYSQL_URL;
    if (previous.DB_SSL === undefined) delete process.env.DB_SSL;
    else process.env.DB_SSL = previous.DB_SSL;
  }
});
