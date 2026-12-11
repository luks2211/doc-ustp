import { test } from "node:test";
import assert from "node:assert/strict";
import bcrypt from "bcryptjs";
import handler, { insertAccount, validateAccountInput } from "../api/users.js";
import { createSession } from "../api/_auth.js";

const validStudent = {
  fullName: "Example Student",
  email: "student@example.edu",
  studentId: "2026001234",
  role: "Student",
  password: "A-strong-temp-password",
};

test("student and alumni accounts require a Student ID", () => {
  const result = validateAccountInput({ ...validStudent, studentId: "" });

  assert.equal(result.error, "Student ID is required for student and alumni accounts.");
});

test("admin accounts can omit Student ID and email is normalized", () => {
  const result = validateAccountInput({
    ...validStudent,
    email: " ADMIN@EXAMPLE.EDU ",
    studentId: "",
    role: "Admin",
  });

  assert.equal(result.error, undefined);
  assert.equal(result.account.email, "admin@example.edu");
  assert.equal(result.account.studentId, null);
});

test("new account passwords are bcrypt-hashed before insertion", async () => {
  const { account } = validateAccountInput(validStudent);
  let insertedValues;
  const pool = {
    async execute(_query, values) {
      insertedValues = values;
      return [{ insertId: 50 }];
    },
  };

  const userId = await insertAccount(pool, account);

  assert.equal(userId, 50);
  assert.notEqual(insertedValues[3], account.password);
  assert.equal(await bcrypt.compare(account.password, insertedValues[3]), true);
});

test("non-admin sessions cannot create accounts", async () => {
  const originalSecret = process.env.SESSION_SECRET;
  process.env.SESSION_SECRET = "test-session-secret-with-at-least-32-chars";
  try {
    const token = createSession(42, "student");
    const response = {
      status(code) {
        this.statusCode = code;
        return this;
      },
      json(body) {
        this.body = body;
        return this;
      },
    };

    await handler({
      method: "POST",
      headers: { cookie: `docustp_session=${token}` },
      body: validStudent,
    }, response);

    assert.equal(response.statusCode, 403);
    assert.match(response.body.error, /permission/i);
  } finally {
    if (originalSecret === undefined) delete process.env.SESSION_SECRET;
    else process.env.SESSION_SECRET = originalSecret;
  }
});
