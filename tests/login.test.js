import { test } from "node:test";
import assert from "node:assert/strict";
import { findUserForLogin } from "../api/login.js";

test("staff login looks up accounts by normalized email", async () => {
  let query;
  let values;
  const expectedUser = { UserID: 12 };
  const pool = {
    async execute(sql, parameters) {
      query = sql;
      values = parameters;
      return [[expectedUser]];
    },
  };

  const user = await findUserForLogin(pool, "staff", " ADMIN@EXAMPLE.COM ");

  assert.match(query, /LOWER\(Email\) = \?/);
  assert.deepEqual(values, ["admin@example.com"]);
  assert.equal(user, expectedUser);
});

test("student login continues to look up accounts by student ID", async () => {
  let query;
  let values;
  const pool = {
    async execute(sql, parameters) {
      query = sql;
      values = parameters;
      return [[{ UserID: 15 }]];
    },
  };

  await findUserForLogin(pool, "student", " 2025302343 ");

  assert.match(query, /StudentID = \?/);
  assert.deepEqual(values, ["2025302343"]);
});
