import { clearSessionCookie } from "./_auth.js";
import { requireMethod } from "./_http.js";

export default function handler(req, res) {
  if (!requireMethod(req, res, "POST")) return;
  clearSessionCookie(res);
  return res.status(200).json({ ok: true });
}
