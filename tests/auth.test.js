import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import {
  createSession,
  publicUser,
  readSession,
  setSessionCookie,
} from "../api/_auth.js";

const originalSecret = process.env.SESSION_SECRET;

before(() => {
  process.env.SESSION_SECRET = "test-session-secret-with-at-least-32-chars";
});

after(() => {
  if (originalSecret === undefined) delete process.env.SESSION_SECRET;
  else process.env.SESSION_SECRET = originalSecret;
});

function requestWithCookie(cookie) {
  return { headers: { cookie } };
}

test("signed sessions round-trip through the HttpOnly cookie", () => {
  const response = { setHeader(name, value) { this[name] = value; } };
  const token = createSession(42, "student");
  setSessionCookie(response, token);
  const session = readSession(requestWithCookie(response["Set-Cookie"]));

  assert.match(response["Set-Cookie"], /HttpOnly/);
  assert.equal(session.userId, 42);
  assert.equal(session.role, "student");
  assert.ok(Number.isSafeInteger(session.expiresAt));
});

test("tampered session signatures are rejected", () => {
  const token = createSession(42, "student");
  const tampered = `${token.slice(0, -1)}${token.endsWith("A") ? "B" : "A"}`;

  assert.equal(readSession(requestWithCookie(`docustp_session=${tampered}`)), null);
});

test("public user data never includes the password hash", () => {
  assert.deepEqual(publicUser({ UserID: 42, PasswordHash: "secret-hash" }), { UserID: 42 });
});
