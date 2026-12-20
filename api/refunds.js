import { getPool, withTransaction } from "./_db.js";
import { requireUser } from "./_auth.js";
import { cleanText, parseId, readBody, sendError } from "./_http.js";

function httpError(status, message) {
  const error = new Error(message);
  error.status = status;
  return error;
}

export function refundAmount(copies, fee) {
  return Math.round(Number(copies) * Number(fee) * 100) / 100;
}

// GCash payments are refunded to GCash, so the admin must record the refund reference.
// In-person payments are refunded in cash at the registrar's office.
export function refundReference(paymentMethod, reference) {
  const clean = cleanText(reference, 60);
  if (/gcash/i.test(String(paymentMethod || ""))) {
    if (!clean) throw httpError(400, "Enter the GCash refund reference number.");
    return clean;
  }
  return clean || "Cash refund at registrar";
}

const REFUND_SELECT = `
  SELECT rf.RefundID, rf.RequestItemID, rf.RequesterID, rf.Amount, rf.Reason, rf.Status,
         rf.RequestedAt, rf.ReviewedAt, rf.AdminNote, rf.RefundRef,
         ri.RequestID, ri.Copies, dt.DocTypeName,
         rq.PaymentMethod, rq.PaymentRef,
         u.FullName, u.Email, u.StudentID, ad.FullName AS AdminName
  FROM Refund rf
  JOIN RequestItem ri  ON ri.RequestItemID = rf.RequestItemID
  JOIN Request rq      ON rq.RequestID = ri.RequestID
  JOIN DocumentType dt ON dt.DocTypeID = ri.DocTypeID
  JOIN Users u         ON u.UserID = rf.RequesterID
  LEFT JOIN Users ad   ON ad.UserID = rf.AdminID`;

function mapRefund(row) {
  return {
    refundId: row.RefundID,
    requestId: row.RequestID,
    requestItemId: row.RequestItemID,
    requesterId: row.RequesterID,
    fullName: row.FullName,
    email: row.Email,
    studentId: row.StudentID,
    docTypeName: row.DocTypeName,
    copies: row.Copies,
    amount: Number(row.Amount),
    reason: row.Reason,
    status: row.Status,
    requestedAt: row.RequestedAt,
    reviewedAt: row.ReviewedAt,
    adminName: row.AdminName,
    adminNote: row.AdminNote,
    refundRef: row.RefundRef,
    paymentMethod: row.PaymentMethod,
    paymentRef: row.PaymentRef,
  };
}

export default async function handler(req, res) {
  if (req.method === "GET") {
    const user = requireUser(req, res, ["student", "alumni", "admin"]);
    if (!user) return;
    try {
      const isAdmin = user.role === "admin";
      const [rows] = await getPool().execute(
        `${REFUND_SELECT} ${isAdmin ? "" : "WHERE rf.RequesterID = ?"} ORDER BY rf.RefundID DESC`,
        isAdmin ? [] : [user.userId],
      );
      return res.status(200).json(rows.map(mapRefund));
    } catch (error) {
      return sendError(res, error);
    }
  }

  if (req.method !== "POST") {
    res.setHeader("Allow", "GET, POST");
    return res.status(405).json({ error: "GET or POST only" });
  }

  let body;
  try {
    body = readBody(req);
  } catch {
    return res.status(400).json({ error: "Invalid request." });
  }

  // ---- A student or alumnus asks for a refund ------------------------------------
  if (body.action === "request") {
    const user = requireUser(req, res, ["student", "alumni"]);
    if (!user) return;
    const requestItemId = parseId(body.requestItemId);
    const reason = cleanText(body.reason, 255);
    if (!requestItemId) return res.status(400).json({ error: "Choose the item to refund." });
    if (reason.length < 5) return res.status(400).json({ error: "Tell the registrar why you are asking for a refund." });
    try {
      const result = await withTransaction(async (connection) => {
        const [rows] = await connection.execute(
          `SELECT ri.RequestItemID, ri.Copies, ri.ItemStatus, rq.RequesterID, rq.PaymentStatus,
                  dt.ProcessingFee
             FROM RequestItem ri
             JOIN Request rq      ON rq.RequestID = ri.RequestID
             JOIN DocumentType dt ON dt.DocTypeID = ri.DocTypeID
            WHERE ri.RequestItemID = ? FOR UPDATE`,
          [requestItemId],
        );
        const item = rows[0];
        if (!item || Number(item.RequesterID) !== user.userId) throw httpError(404, "Request item not found.");
        if (item.ItemStatus !== "Cancelled") throw httpError(409, "Only a cancelled item can be refunded.");
        if (item.PaymentStatus !== "Paid") throw httpError(409, "Only a paid request can be refunded.");
        const [active] = await connection.execute(
          "SELECT RefundID FROM Refund WHERE RequestItemID = ? AND Status IN ('Pending','Approved') LIMIT 1",
          [requestItemId],
        );
        if (active.length) throw httpError(409, "This item already has a pending or approved refund.");
        const amount = refundAmount(item.Copies, item.ProcessingFee);
        const [inserted] = await connection.execute(
          "INSERT INTO Refund (RequestItemID, RequesterID, Amount, Reason) VALUES (?, ?, ?, ?)",
          [requestItemId, user.userId, amount, reason],
        );
        return { refundId: inserted.insertId, amount, status: "Pending" };
      });
      return res.status(201).json(result);
    } catch (error) {
      return sendError(res, error, error.status || 500);
    }
  }

  // ---- The admin approves or rejects it -------------------------------------------
  if (body.action === "decide") {
    const user = requireUser(req, res, ["admin"]);
    if (!user) return;
    const refundId = parseId(body.refundId);
    const decision = body.decision;
    const note = cleanText(body.note, 255);
    if (!refundId || !["Approved", "Rejected"].includes(decision)) {
      return res.status(400).json({ error: "Choose approve or reject." });
    }
    if (decision === "Rejected" && !note) {
      return res.status(400).json({ error: "Add a reason for rejecting this refund." });
    }
    try {
      const result = await withTransaction(async (connection) => {
        const [rows] = await connection.execute(
          `SELECT rf.RefundID, rf.Status, rq.PaymentMethod
             FROM Refund rf
             JOIN RequestItem ri ON ri.RequestItemID = rf.RequestItemID
             JOIN Request rq     ON rq.RequestID = ri.RequestID
            WHERE rf.RefundID = ? FOR UPDATE`,
          [refundId],
        );
        const refund = rows[0];
        if (!refund) throw httpError(404, "Refund not found.");
        if (refund.Status !== "Pending") throw httpError(409, "This refund was already reviewed.");
        const reference = decision === "Approved" ? refundReference(refund.PaymentMethod, body.reference) : null;
        await connection.execute(
          `UPDATE Refund SET Status = ?, AdminID = ?, ReviewedAt = NOW(), AdminNote = ?, RefundRef = ?
            WHERE RefundID = ?`,
          [decision, user.userId, note || null, reference, refundId],
        );
        return { refundId, status: decision };
      });
      return res.status(200).json(result);
    } catch (error) {
      return sendError(res, error, error.status || 500);
    }
  }

  return res.status(400).json({ error: "Choose a valid refund action." });
}
