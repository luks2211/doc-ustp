import { getPool, withTransaction } from "./_db.js";
import { requireUser } from "./_auth.js";
import { cleanText, parseId, readBody, requireMethod, sendError } from "./_http.js";

function fail(message, status) {
  const error = new Error(message);
  error.status = status;
  return error;
}

function mapRefund(row) {
  return {
    refundId: row.RefundID,
    requestId: row.RequestID,
    requesterId: row.RequesterID,
    fullName: row.FullName,
    studentId: row.StudentID,
    reason: row.Reason,
    refundContact: row.RefundContact,
    amount: Number(row.Amount),
    status: row.Status,
    adminNote: row.AdminNote,
    createdAt: row.CreatedAt,
    reviewedAt: row.ReviewedAt,
    paymentMethod: row.PaymentMethod,
    paymentRef: row.PaymentRef,
  };
}

export default async function handler(req, res) {
  const user = requireUser(req, res, ["student", "alumni", "staff", "admin"]);
  if (!user) return;

  if (req.method === "GET") {
    try {
      const isStaff = ["staff", "admin"].includes(user.role);
      const [rows] = await getPool().execute(
        `SELECT rf.*, u.FullName, u.StudentID, rq.PaymentMethod, rq.PaymentRef
         FROM RefundRequest rf
         JOIN Users u ON u.UserID = rf.RequesterID
         JOIN Request rq ON rq.RequestID = rf.RequestID
         ${isStaff ? "" : "WHERE rf.RequesterID = ?"}
         ORDER BY rf.CreatedAt DESC, rf.RefundID DESC`,
        isStaff ? [] : [user.userId],
      );
      return res.status(200).json(rows.map(mapRefund));
    } catch (error) {
      return sendError(res, error);
    }
  }

  if (!requireMethod(req, res, "POST")) return;
  const body = readBody(req);

  // Student/alumni: ask for a refund of a paid request.
  if (body.action === "request") {
    if (!["student", "alumni"].includes(user.role)) {
      return res.status(403).json({ error: "Only students and alumni can request a refund." });
    }
    const requestId = parseId(body.requestId);
    const reason = cleanText(body.reason, 255);
    const refundContact = cleanText(body.refundContact, 50);
    if (!requestId || !reason) {
      return res.status(400).json({ error: "Add the reason for your refund." });
    }
    try {
      const result = await withTransaction(async (connection) => {
        const [requests] = await connection.execute(
          "SELECT RequestID, RequesterID, PaymentStatus, PaymentMethod FROM Request WHERE RequestID = ? FOR UPDATE",
          [requestId],
        );
        const request = requests[0];
        if (!request || Number(request.RequesterID) !== user.userId) throw fail("Request not found.", 404);
        if (request.PaymentStatus !== "Paid") throw fail("Only paid requests can be refunded.", 409);
        if (request.PaymentMethod === "GCash" && !refundContact) {
          throw fail("Enter the GCash number where the refund should be sent.", 400);
        }
        const [claimed] = await connection.execute(
          `SELECT COUNT(*) AS Claimed FROM ReservationItem rv
           JOIN RequestItem ri ON ri.RequestItemID = rv.RequestItemID
           WHERE ri.RequestID = ? AND rv.ReservationStatus = 'Archived'`,
          [requestId],
        );
        if (Number(claimed[0].Claimed) > 0) throw fail("Claimed documents cannot be refunded.", 409);
        const [existing] = await connection.execute(
          "SELECT RefundID FROM RefundRequest WHERE RequestID = ? AND Status IN ('Pending', 'Approved')",
          [requestId],
        );
        if (existing.length) throw fail("A refund for this request is already pending or completed.", 409);
        const [totals] = await connection.execute(
          `SELECT COALESCE(SUM(dt.ProcessingFee * ri.Copies), 0) AS Total
           FROM RequestItem ri JOIN DocumentType dt ON dt.DocTypeID = ri.DocTypeID
           WHERE ri.RequestID = ?`,
          [requestId],
        );
        const [inserted] = await connection.execute(
          `INSERT INTO RefundRequest (RequestID, RequesterID, Reason, RefundContact, Amount, Status)
           VALUES (?, ?, ?, ?, ?, 'Pending')`,
          [requestId, user.userId, reason, refundContact || null, totals[0].Total],
        );
        return { refundId: inserted.insertId, requestId, status: "Pending" };
      });
      return res.status(201).json(result);
    } catch (error) {
      return sendError(res, error, error.status || 500);
    }
  }

  // Administrator: confirm (refunded) or reject the refund request.
  if (body.action === "review") {
    if (user.role !== "admin") {
      return res.status(403).json({ error: "Only administrators can confirm refunds." });
    }
    const refundId = parseId(body.refundId);
    const decision = body.decision;
    const adminNote = cleanText(body.note, 255);
    if (!refundId || !["Approved", "Rejected"].includes(decision)) {
      return res.status(400).json({ error: "Choose a valid refund decision." });
    }
    if (decision === "Rejected" && !adminNote) {
      return res.status(400).json({ error: "Add a note explaining why the refund is rejected." });
    }
    try {
      const result = await withTransaction(async (connection) => {
        const [rows] = await connection.execute("SELECT * FROM RefundRequest WHERE RefundID = ? FOR UPDATE", [refundId]);
        const refund = rows[0];
        if (!refund || refund.Status !== "Pending") throw fail("This refund has already been reviewed.", 409);
        if (decision === "Approved") {
          const [claimed] = await connection.execute(
            `SELECT COUNT(*) AS Claimed FROM ReservationItem rv
             JOIN RequestItem ri ON ri.RequestItemID = rv.RequestItemID
             WHERE ri.RequestID = ? AND rv.ReservationStatus = 'Archived'`,
            [refund.RequestID],
          );
          if (Number(claimed[0].Claimed) > 0) throw fail("This request was already claimed, so it cannot be refunded.", 409);
          // Refunded: free the claim slots.
          await connection.execute(
            `UPDATE ReservationItem rv JOIN RequestItem ri ON ri.RequestItemID = rv.RequestItemID
             SET rv.ReservationStatus = 'Cancelled'
             WHERE ri.RequestID = ? AND rv.ReservationStatus = 'Reserved'`,
            [refund.RequestID],
          );
          await connection.execute("UPDATE RequestItem SET ItemStatus = 'Cancelled' WHERE RequestID = ?", [refund.RequestID]);
        }
        await connection.execute(
          "UPDATE RefundRequest SET Status = ?, AdminNote = ?, ReviewedBy = ?, ReviewedAt = NOW() WHERE RefundID = ?",
          [decision, adminNote || null, user.userId, refundId],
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
