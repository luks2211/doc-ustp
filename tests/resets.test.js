import { test } from "node:test";
import assert from "node:assert/strict";
import { createResetRequest } from "../api/_resets.js";

function fakePool(users) {
  const calls = [];
  return { calls, async execute(sql, values) { calls.push({ sql, values }); return [calls.length === 1 ? users : {}]; } };
}

test("an unknown Student ID creates no request", async () => {
  const pool = fakePool([]);
  await createResetRequest(pool, "000");
  assert.equal(pool.calls.length, 1);
});

test("a known student gets one pending request", async () => {
  const pool = fakePool([{ UserID: 7 }]);
  await createResetRequest(pool, "2025302343");
  assert.match(pool.calls[1].sql, /NOT EXISTS/);
  assert.deepEqual(pool.calls[1].values, [7, 7]);
});
