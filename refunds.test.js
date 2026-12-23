import { test } from "node:test";
import assert from "node:assert/strict";
import handler from "../api/refunds.js";
import { createSession } from "../api/_auth.js";

async function call(role, body) {
  const originalSecret = process.env.SESSION_SECRET;
  process.env.SESSION_SECRET = "test-session-secret-with-at-least-32-chars";
  try {
    const token = createSession(42, role);
    const response = {
      status(code) { this.statusCode = code; return this; },
      json(payload) { this.body = payload; return this; },
      setHeader() {},
    };
    await handler({ method: "POST", headers: { cookie: `docustp_session=${token}` }, body }, response);
    return response;
  } finally {
    if (originalSecret === undefined) delete process.env.SESSION_SECRET;
    else process.env.SESSION_SECRET = originalSecret;
  }
}

test("students cannot confirm their own refund", async () => {
  const response = await call("student", { action: "review", refundId: 1, decision: "Approved" });
  assert.equal(response.statusCode, 403);
});

test("staff cannot request refunds on behalf of students", async () => {
  const response = await call("staff", { action: "request", requestId: 1, reason: "test" });
  assert.equal(response.statusCode, 403);
});

test("a refund request needs a reason", async () => {
  const response = await call("student", { action: "request", requestId: 1, reason: "" });
  assert.equal(response.statusCode, 400);
});

test("rejecting a refund needs an admin note", async () => {
  const response = await call("admin", { action: "review", refundId: 1, decision: "Rejected", note: "" });
  assert.equal(response.statusCode, 400);
});
