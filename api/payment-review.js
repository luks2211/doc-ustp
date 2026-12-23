import { recordAppliedAction } from "./_approval.js";
import { getPool, withTransaction } from "./_db.js";
import { requireUser } from "./_auth.js";
import { readSlot } from "./_availability.js";
import { cleanText, parseId, readBody, requireMethod, sendError } from "./_http.js";

export function getPaidPaymentReference(paymentMethod, paymentRef) {
  const reference = cleanText(paymentRef, 30);
  if (reference) return reference;
  // accepts "In Person", "in_person", "In-Person", "IN PERSON"
  if (/^in[\s_-]*person$/i.test(String(paymentMethod ?? "").trim())) return "In-person payment";

  const error = new Error("A payment reference is required before marking this payment as paid.");
  error.status = 409;
  throw error;
}

export default async function handler(req, res) {
  const user = requireUser(req, res, ["staff", "admin"]);
  if (!user) return;

  if (req.method === "GET") {
    try {
      const [rows] = await getPool().query(
        `SELECT rq.RequestID, rq.DateFiled, rq.PaymentStatus, rq.PaymentMethod, rq.PaymentRef,
                u.UserID AS RequesterID, u.StudentID, u.FullName, u.Email,
                ri.RequestItemID, ri.DocTypeID, dt.DocTypeName, dt.ProcessingFee,
                ri.Purpose, ri.Copies, ri.ItemStatus, ri.RequestedScheduleID,
                s.AvailableDate, s.SlotStart
         FROM Request rq
         JOIN Users u ON u.UserID = rq.RequesterID
         LEFT JOIN RequestItem ri ON ri.RequestID = rq.RequestID
         LEFT JOIN DocumentType dt ON dt.DocTypeID = ri.DocTypeID
         LEFT JOIN Schedule s ON s.ScheduleID = ri.RequestedScheduleID
         WHERE rq.PaymentStatus IN ('Pending', 'Unpaid')
         ORDER BY rq.DateFiled, rq.RequestID, ri.RequestItemID`,
      );
      const requests = new Map();
      for (const row of rows) {
        let request = requests.get(row.RequestID);
        if (!request) {
          request = {
            requestId: row.RequestID,
            dateFiled: row.DateFiled,
            paymentStatus: row.PaymentStatus,
            paymentMethod: row.PaymentMethod,
            paymentRef: row.PaymentRef,
            requester: {
              userId: row.RequesterID,
              studentId: row.StudentID,
              fullName: row.FullName,
              email: row.Email,
            },
            items: [],
          };
          requests.set(row.RequestID, request);
        }
        if (row.RequestItemID !== null) {
          request.items.push({
            requestItemId: row.RequestItemID,
            docTypeId: row.DocTypeID,
            docTypeName: row.DocTypeName,
            processingFee: row.ProcessingFee,
            purpose: row.Purpose,
            copies: row.Copies,
            itemStatus: row.ItemStatus,
            scheduleId: row.RequestedScheduleID,
            availableDate: row.AvailableDate,
            slotStart: row.SlotStart,
          });
        }
      }
      return res.status(200).json([...requests.values()]);
    } catch (error) {
      return sendError(res, error);
    }
  }

  if (!requireMethod(req, res, "POST")) return;
  const body = readBody(req);
  const requestId = parseId(body.requestId);
  const decision = body.decision;
  const reason = cleanText(body.reason, 255);
  if (!requestId || !["paid", "reject"].includes(decision)) {
    return res.status(400).json({ error: "Choose a valid payment decision." });
  }
  if (decision === "reject" && !reason) {
    return res.status(400).json({ error: "Add a reason before rejecting a payment." });
  }

  try {
    const result = await withTransaction(async (connection) => {
      const [requestRows] = await connection.execute(
        "SELECT RequestID, PaymentStatus, PaymentMethod, PaymentRef FROM Request WHERE RequestID = ? FOR UPDATE",
        [requestId],
      );
      if (!requestRows.length || !["Pending", "Unpaid"].includes(requestRows[0].PaymentStatus)) {
        const error = new Error("This payment request has already been reviewed.");
        error.status = 409;
        throw error;
      }
      const status = decision === "paid" ? "Paid" : "Rejected";
      const paymentReference = decision === "paid"
        ? getPaidPaymentReference(requestRows[0].PaymentMethod, requestRows[0].PaymentRef)
        : null;
      await connection.execute(
        "UPDATE Request SET PaymentStatus = ?, PaymentRef = COALESCE(?, PaymentRef) WHERE RequestID = ?",
        [status, paymentReference, requestId],
      );

      if (decision === "paid") {
        const [items] = await connection.execute(
          `SELECT RequestItemID, RequestedScheduleID FROM RequestItem
           WHERE RequestID = ? ORDER BY RequestedScheduleID, RequestItemID`,
          [requestId],
        );
        if (!items.length || items.some((item) => !item.RequestedScheduleID)) {
          const error = new Error("This request has no valid schedule selections.");
          error.status = 409;
          throw error;
        }
        for (const item of items) {
          const slot = await readSlot(connection, Number(item.RequestedScheduleID));
          if (!slot || slot.IsClosed || slot.SlotsLeft < 1) {
            const error = new Error("A requested slot is no longer available. The payment was not marked as paid.");
            error.status = 409;
            throw error;
          }
          await connection.execute(
            `INSERT INTO ReservationItem (RequestItemID, ScheduleID, ReservationStatus)
             VALUES (?, ?, 'Reserved')`,
            [item.RequestItemID, item.RequestedScheduleID],
          );
          await connection.execute(
            "UPDATE RequestItem SET ItemStatus = 'Ready for Claiming' WHERE RequestItemID = ?",
            [item.RequestItemID],
          );
        }
      }

      // Every payment decision is recorded in Action Logs: staff entries wait for the
      // admin to acknowledge, an admin's own decision is recorded as approved.
      const [who] = await connection.execute(
        `SELECT u.FullName FROM Request rq JOIN Users u ON u.UserID = rq.RequesterID WHERE rq.RequestID = ?`,
        [requestId],
      );
      await recordAppliedAction(connection, {
        user, targetType: "Request", targetId: requestId,
        reason: reason || `Payment marked ${status}.`,
        data: { kind: "payment", requestId, status, requester: who[0]?.FullName, method: requestRows[0].PaymentMethod },
      });
      return { requestId, paymentStatus: status };
    });
    return res.status(200).json(result);
  } catch (error) {
    return sendError(res, error, error.status || 500);
  }
}
