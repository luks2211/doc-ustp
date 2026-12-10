import { getPool } from "./_db.js";
import { requireUser } from "./_auth.js";
import { cleanText, readBody, requireMethod, sendError } from "./_http.js";

export default async function handler(req, res) {
  const user = requireUser(req, res);
  if (!user) return;

  if (req.method === "GET") {
    try {
      const [rows] = await getPool().query(
        "SELECT DocTypeID, DocTypeName, Requirements, ProcessingFee FROM DocumentType ORDER BY DocTypeName",
      );
      return res.status(200).json(rows);
    } catch (error) {
      return sendError(res, error);
    }
  }
  if (!requireMethod(req, res, "POST")) return;
  if (user.role !== "admin") return res.status(403).json({ error: "Administrator access is required." });

  const body = readBody(req);
  const name = cleanText(body.DocTypeName, 80);
  const requirements = cleanText(body.Requirements, 255);
  const fee = Number(body.ProcessingFee);
  if (!name || !Number.isFinite(fee) || fee < 0) {
    return res.status(400).json({ error: "Enter a document name and a valid non-negative fee." });
  }
  try {
    const [result] = await getPool().execute(
      "INSERT INTO DocumentType (DocTypeName, Requirements, ProcessingFee) VALUES (?, ?, ?)",
      [name, requirements || null, fee],
    );
    return res.status(201).json({ DocTypeID: result.insertId });
  } catch (error) {
    return sendError(res, error, error.code === "ER_DUP_ENTRY" ? 409 : 500);
  }
}
