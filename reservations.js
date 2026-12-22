import { getPool, withTransaction } from "./_db.js";
import { requireUser } from "./_auth.js";
import { readSlot } from "./_availability.js";
import { applyReschedule } from "./_reschedule.js";
import { cleanText, parseId, readBody, requireMethod, sendError } from "./_http.js";
import { isMissed, manilaToday } from "./_dates.js";

export default async function handler(req, res) {
  const user = requireUser(req, res, ["student", "alumni", "staff", "admin"]);
  if (!user) return;

  if (req.method === "GET") {
    try {
      const isStaff = ["staff", "admin"].includes(user.role);
      const where = isStaff ? "" : "WHERE rq.RequesterID = ?";
      const params = isStaff ? [] : [user.userId];
      const [rows] = await getPool().execute(
        `SELECT rv.ReservationID, rv.RequestItemID, rv.ScheduleID, rv.ReservationStatus,
                s.AvailableDate, s.SlotStart,
                ri.DocTypeID, dt.DocTypeName, ri.Copies, ri.Purpose, ri.ItemStatus,
                rq.RequestID, rq.PaymentStatus, rq.PaymentMethod, rq.PaymentRef,
                u.UserID AS RequesterID, u.StudentID, u.FullName, u.Email,
                (SELECT rf.Status FROM RefundRequest rf WHERE rf.RequestID = rq.RequestID
                 ORDER BY rf.RefundID DESC LIMIT 1) AS RefundStatus
         FROM ReservationItem rv
         JOIN RequestItem ri ON ri.RequestItemID = rv.RequestItemID
         JOIN Request rq ON rq.RequestID = ri.RequestID
         JOIN Users u ON u.UserID = rq.RequesterID
         JOIN DocumentType dt ON dt.DocTypeID = ri.DocTypeID
         JOIN Schedule s ON s.ScheduleID = rv.ScheduleID
         ${where}
         ORDER BY s.AvailableDate, s.SlotStart, rv.ReservationID DESC`,
        params,
      );
      const today = manilaToday();
      return res.status(200).json(rows.map((row) => ({
        id: row.ReservationID,
        reservationId: row.ReservationID,
        requestId: row.RequestID,
        requestItemId: row.RequestItemID,
        scheduleId: row.ScheduleID,
        status: row.ReservationStatus,
        archived: row.ReservationStatus === "Archived",
        missed: isMissed(row.ReservationStatus, row.AvailableDate, today),
        paid: row.PaymentStatus === "Paid",
        paymentMethod: row.PaymentMethod,
        paymentRef: row.PaymentRef,
        date: row.AvailableDate,
        time: row.SlotStart,
        docTypeId: row.DocTypeID,
        docTypeName: row.DocTypeName,
        copies: row.Copies,
        purpose: row.Purpose,
        itemStatus: row.ItemStatus,
        refundStatus: row.RefundStatus || null,
        requesterId: row.RequesterID,
        studentId: row.StudentID,
        fullName: row.FullName,
        email: row.Email,
      })));
    } catch (error) {
      return sendError(res, error);
    }
  }

  if (!requireMethod(req, res, "POST")) return;
  const body = readBody(req);
  const reservationId = parseId(body.reservationId);
  if (!reservationId || !["cancel", "reschedule", "claim"].includes(body.action)) {
    return res.status(400).json({ error: "Choose a valid reservation action." });
  }
  const scheduleId = body.action === "reschedule" ? parseId(body.scheduleId) : null;
  if (body.action === "reschedule" && !scheduleId) {
    return res.status(400).json({ error: "Choose an available schedule slot." });
  }

  try {
    const result = await withTransaction(async (connection) => {
      const [rows] = await connection.execute(
        `SELECT rv.ReservationID, rv.ScheduleID, rv.ReservationStatus, ri.RequestItemID,
                ri.DocTypeID, rq.RequesterID, rq.RequestID, rq.PaymentStatus
         FROM ReservationItem rv
         JOIN RequestItem ri ON ri.RequestItemID = rv.RequestItemID
         JOIN Request rq ON rq.RequestID = ri.RequestID
         WHERE rv.ReservationID = ? FOR UPDATE`,
        [reservationId],
      );
      const reservation = rows[0];
      if (!reservation) {
        const error = new Error("Reservation not found.");
        error.status = 404;
        throw error;
      }
      const isStaff = ["staff", "admin"].includes(user.role);
      if (!isStaff && Number(reservation.RequesterID) !== user.userId) {
        const error = new Error("You cannot change another user’s reservation.");
        error.status = 403;
        throw error;
      }
      const canChange = reservation.ReservationStatus === "Reserved"
        || (body.action === "reschedule" && reservation.ReservationStatus === "Cancelled" && reservation.PaymentStatus === "Paid");
      if (!canChange) {
        const error = new Error("Only active reservations can be changed.");
        error.status = 409;
        throw error;
      }

      if (body.action === "claim") {
        if (user.role !== "admin") {
          const error = new Error("Only an administrator can confirm a claim.");
          error.status = 403;
          throw error;
        }
        if (reservation.PaymentStatus !== "Paid") {
          const error = new Error("Only paid requests can be marked as claimed.");
          error.status = 409;
          throw error;
        }
        const [refunds] = await connection.execute(
          "SELECT RefundID FROM RefundRequest WHERE RequestID = ? AND Status = 'Pending'",
          [reservation.RequestID],
        );
        if (refunds.length) {
          const error = new Error("A refund request is pending for this request. Review the refund first.");
          error.status = 409;
          throw error;
        }
        await connection.execute(
          "UPDATE ReservationItem SET ReservationStatus = 'Archived' WHERE ReservationID = ?",
          [reservationId],
        );
        return { reservationId, status: "Archived" };
      }

      if (body.action === "cancel") {
        await connection.execute(
          "UPDATE ReservationItem SET ReservationStatus = 'Cancelled' WHERE ReservationID = ?",
          [reservationId],
        );
        await connection.execute(
          "UPDATE RequestItem SET ItemStatus = 'Cancelled' WHERE RequestItemID = ?",
          [reservation.RequestItemID],
        );
        return { reservationId, status: "Cancelled" };
      }

      if (user.role === "admin") {
        await applyReschedule(connection, reservationId, scheduleId);
        return { reservationId, scheduleId, pending: false };
      }

      // Students, alumni and staff submit a request; an administrator approves it in Action Logs.
      if (reservation.ReservationStatus === "Reserved" && scheduleId === Number(reservation.ScheduleID)) {
        const error = new Error("Choose a different schedule slot.");
        error.status = 400;
        throw error;
      }
      const slot = await readSlot(connection, scheduleId);
      if (!slot || slot.IsClosed || Number(slot.DocTypeID) !== Number(reservation.DocTypeID) || slot.SlotsLeft < 1) {
        const error = new Error("That slot is unavailable for this document type.");
        error.status = 409;
        throw error;
      }
      const [pending] = await connection.execute(
        `SELECT LogID FROM ActionLog
         WHERE Status = 'Pending' AND TargetType = 'Request'
           AND JSON_UNQUOTE(JSON_EXTRACT(ActionData, '$.type')) = 'reschedule'
           AND JSON_EXTRACT(ActionData, '$.reservationId') = ?`,
        [reservationId],
      );
      if (pending.length) {
        const error = new Error("A reschedule request for this reservation is already waiting for admin approval.");
        error.status = 409;
        throw error;
      }
      const reason = cleanText(body.reason, 255) || "Reschedule requested";
      await connection.execute(
        `INSERT INTO ActionLog
           (StaffID, AdminID, TargetType, TargetID, ActionType, Reason, Status, ReviewedAt, ActionData)
         VALUES (?, NULL, 'Request', ?, 'Edit', ?, 'Pending', NULL, ?)`,
        [
          user.userId,
          reservation.RequestID,
          `Reschedule: ${reason}`.slice(0, 255),
          JSON.stringify({ type: "reschedule", reservationId, scheduleId, fromScheduleId: Number(reservation.ScheduleID) }),
        ],
      );
      return { reservationId, scheduleId, pending: true };
    });
    return res.status(result.pending ? 202 : 200).json(result);
  } catch (error) {
    return sendError(res, error, error.status || 500);
  }
}
