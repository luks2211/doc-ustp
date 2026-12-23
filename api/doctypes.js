import { getPool } from "./_db.js";
import { requireUser } from "./_auth.js";
import { cleanText, parseId, readBody, requireMethod, sendError } from "./_http.js";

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
  if (!["POST", "PATCH", "DELETE"].includes(req.method)) {
    res.setHeader("Allow", "GET, POST, PATCH, DELETE");
    return res.status(405).json({ error: "Method not allowed" });
  }
  if (user.role !== "admin") return res.status(403).json({ error: "Administrator access is required." });

  const body = readBody(req);

  if (req.method === "DELETE") {
    const id = parseId(body.DocTypeID);
    if (!id) return res.status(400).json({ error: "Choose a document type." });
    try {
      const [result] = await getPool().execute("DELETE FROM DocumentType WHERE DocTypeID = ?", [id]);
      if (!result.affectedRows) return res.status(404).json({ error: "Document type not found." });
      return res.status(200).json({ deleted: id });
    } catch (error) {
      if (error.errno === 1451) {
        return res.status(409).json({ error: "This document type is already used by requests or schedules, so it cannot be deleted. Set its fee or rename it instead." });
      }
      return sendError(res, error);
    }
  }

  const name = cleanText(body.DocTypeName, 80);
  const requirements = cleanText(body.Requirements, 255);
  const fee = Number(body.ProcessingFee);
  if (!name || !Number.isFinite(fee) || fee < 0 || fee > 99999) {
    return res.status(400).json({ error: "Enter a document name and a valid non-negative fee." });
  }
  if (req.method === "PATCH") {
    const id = parseId(body.DocTypeID);
    if (!id) return res.status(400).json({ error: "Choose a document type." });
    try {
      const [result] = await getPool().execute(
        "UPDATE DocumentType SET DocTypeName = ?, Requirements = ?, ProcessingFee = ? WHERE DocTypeID = ?",
        [name, requirements || null, fee, id],
      );
      if (!result.affectedRows) return res.status(404).json({ error: "Document type not found." });
      return res.status(200).json({ DocTypeID: id });
    } catch (error) {
      return sendError(res, error, error.code === "ER_DUP_ENTRY" ? 409 : 500);
    }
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
