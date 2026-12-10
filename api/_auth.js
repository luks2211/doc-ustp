import { createHmac, timingSafeEqual } from "node:crypto";

const COOKIE_NAME = "docustp_session";
const SESSION_SECONDS = 60 * 60 * 8;

function getSecret() {
  const secret = process.env.SESSION_SECRET;
  if (!secret || secret.length < 32) {
    throw new Error("SESSION_SECRET must contain at least 32 characters.");
  }
  return secret;
}

function signature(payload) {
  return createHmac("sha256", getSecret()).update(payload).digest("base64url");
}

export function createSession(userId, role) {
  const payload = Buffer.from(JSON.stringify({
    userId,
    role,
    expiresAt: Math.floor(Date.now() / 1000) + SESSION_SECONDS,
  })).toString("base64url");
  return `${payload}.${signature(payload)}`;
}

function readCookie(req) {
  const cookies = String(req.headers.cookie || "").split(";");
  const entry = cookies.map((cookie) => cookie.trim()).find((cookie) => cookie.startsWith(`${COOKIE_NAME}=`));
  if (!entry) return "";
  try {
    return decodeURIComponent(entry.slice(COOKIE_NAME.length + 1));
  } catch {
    return "";
  }
}

export function readSession(req) {
  const token = readCookie(req);
  const [payload, providedSignature] = token.split(".");
  if (!payload || !providedSignature) return null;

  const expectedSignature = signature(payload);
  const provided = Buffer.from(providedSignature);
  const expected = Buffer.from(expectedSignature);
  if (provided.length !== expected.length || !timingSafeEqual(provided, expected)) return null;

  try {
    const session = JSON.parse(Buffer.from(payload, "base64url").toString("utf8"));
    if (!Number.isSafeInteger(session.userId) || session.expiresAt <= Math.floor(Date.now() / 1000)) return null;
    return session;
  } catch {
    return null;
  }
}

export function requireUser(req, res, roles = []) {
  const session = readSession(req);
  if (!session) {
    res.status(401).json({ error: "Please sign in to continue." });
    return null;
  }
  if (roles.length && !roles.includes(String(session.role).toLowerCase())) {
    res.status(403).json({ error: "You do not have permission to perform this action." });
    return null;
  }
  return session;
}

export function setSessionCookie(res, token) {
  const secure = process.env.NODE_ENV === "production" ? "; Secure" : "";
  res.setHeader("Set-Cookie", `${COOKIE_NAME}=${encodeURIComponent(token)}; HttpOnly; SameSite=Lax; Path=/; Max-Age=${SESSION_SECONDS}${secure}`);
}

export function clearSessionCookie(res) {
  const secure = process.env.NODE_ENV === "production" ? "; Secure" : "";
  res.setHeader("Set-Cookie", `${COOKIE_NAME}=; HttpOnly; SameSite=Lax; Path=/; Max-Age=0${secure}`);
}

export function publicUser(row) {
  const { PasswordHash, ...user } = row;
  return user;
}
