import { getPool } from "./_db.js";
import { requireMethod, sendError } from "./_http.js";

export default async function handler(req, res) {
  if (!requireMethod(req, res, "GET")) return;
  try {
    await getPool().query("SELECT 1");
    return res.status(200).json({ ok: true });
  } catch (error) {
    return sendError(res, error);
  }
}
