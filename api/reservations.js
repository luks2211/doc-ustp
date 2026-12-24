import { getPool, withTransaction } from "./_db.js";
import { requireUser } from "./_auth.js";
import { readSlot } from "./_availability.js";
import { cleanText, parseId, readBody, requireMethod, sendError } from "./_http.js";
import {
  assertSlotUsable,
  hasPendingChange,
  httpError,
  insertRescheduleLog,
  describeReservation,
  moveReservation,
  readSlotLabel,
  recordAppliedAction,
} from "./_approval.js";
import { isMissed, manilaToday } from "./_dates.js";

export default async function handler(req, res) {
  const user = requireUser(req, res, ["student", "alumni", "staff", "admin"]);
  if (!user) return;

  if (req.method === "GET") {
    try {
      const isStaff = ["staff", "admin"].includes(user.role);
      const where = isStaff ? "" : "WHERE rq.RequesterID = ?";
      const params = isStaff ? [] : [user.userId];
      const query = (refundColumn) => `SELECT rv.ReservationID, rv.RequestItemID, rv.ScheduleID, rv.ReservationStatus,
                s.AvailableDate, s.SlotStart,
                EXISTS (SELECT 1 FROM ActionLog l
                        WHERE l.TargetType = 'Reservation' AND l.TargetID = rv.ReservationID
                          AND l.ActionType = 'Edit' AND l.Status = 'Pending') AS HasPendingChange,
                ri.DocTypeID, dt.DocTypeName, ri.Copies, ri.Purpose, ri.ItemStatus,
                rq.RequestID, rq.PaymentStatus, rq.PaymentMethod, rq.PaymentRef,
                dt.ProcessingFee, ${refundColumn} AS RefundStatus,
                u.UserID AS RequesterID, u.StudentID, u.FullName, u.Email
         FROM ReservationItem rv
         JOIN RequestItem ri ON ri.RequestItemID = rv.RequestItemID
         JOIN Request rq ON rq.RequestID = ri.RequestID
         JOIN Users u ON u.UserID = rq.RequesterID
         JOIN DocumentType dt ON dt.DocTypeID = ri.DocTypeID
         JOIN Schedule s ON s.ScheduleID = rv.ScheduleID
         ${where}
         ORDER BY s.AvailableDate, s.SlotStart, rv.ReservationID DESC`;
      let rows;
      try {
        [rows] = await getPool().execute(
          query("(SELECT rf.Status FROM Refund rf WHERE rf.RequestItemID = rv.RequestItemID ORDER BY rf.RefundID DESC LIMIT 1)"),
          params,
        );
      } catch (error) {
        // The Refund table is created by migration 003; keep the page working until it is run.
        if (error.errno !== 1146) throw error;
        [rows] = await getPool().execute(query("NULL"), params);
      }
      const today = manilaToday();
      return res.status(200).json(rows.map((row) => ({
        id: row.ReservationID,
        reservationId: row.ReservationID,
        requestId: row.RequestID,
        requestItemId: row.RequestItemID,
        scheduleId: row.ScheduleID,
        status: row.ReservationStatus,
        archived: row.ReservationStatus === "Archived",
        pendingChange: Boolean(Number(row.HasPendingChange)),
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
        refundAmount: Math.round(Number(row.ProcessingFee) * Number(row.Copies) * 100) / 100,
        refundable: row.ReservationStatus === "Cancelled" && row.ItemStatus === "Cancelled"
          && row.PaymentStatus === "Paid" && (!row.RefundStatus || row.RefundStatus === "Rejected"),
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
  if (!reservationId || !["cancel", "reschedule", "release"].includes(body.action)) {
    return res.status(400).json({ error: "Choose a valid reservation action." });
  }
  const scheduleId = body.action === "reschedule" ? parseId(body.scheduleId) : null;
  if (body.action === "reschedule" && !scheduleId) {
    return res.status(400).json({ error: "Choose an available schedule slot." });
  }

  const needsApproval = user.role === "staff";
  const reason = cleanText(body.reason, 255);
  if (body.action === "reschedule" && needsApproval && !reason) {
    return res.status(400).json({ error: "Add a reason for rescheduling this reservation." });
  }

  try {
    const result = await withTransaction(async (connection) => {
      const [rows] = await connection.execute(
        `SELECT rv.ReservationID, rv.ScheduleID, rv.ReservationStatus, ri.RequestItemID,
                ri.DocTypeID, rq.RequesterID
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
      if (body.action === "release" && !isStaff) {
        const error = new Error("Only registrar staff can release documents.");
        error.status = 403;
        throw error;
      }
      if (reservation.ReservationStatus !== "Reserved") {
        const error = new Error("Only active reservations can be changed.");
        error.status = 409;
        throw error;
      }

      if (body.action === "release") {
        await connection.execute(
          "UPDATE ReservationItem SET ReservationStatus = 'Claimed' WHERE ReservationID = ?",
          [reservationId],
        );
        await recordAppliedAction(connection, {
          user, targetType: "Reservation", targetId: reservationId,
          reason: "Document released to the requester.",
          data: { kind: "release", ...(await describeReservation(connection, reservationId)) },
        });
        return { reservationId, status: "Claimed" };
      }

      if (body.action === "cancel" && user.role === "staff") {
        // Staff cancellations wait for an admin, like reschedules do.
        if (!reason) throw httpError("Add a reason for cancelling this reservation.", 400);
        if (await hasPendingChange(connection, reservationId)) {
          throw httpError("A change for this reservation is already waiting for admin approval.", 409);
        }
        const logId = await insertRescheduleLog(connection, {
          user, reservationId, reason, approved: false,
          actionData: { kind: "cancel-request", reservationId, requestItemId: reservation.RequestItemID, ...(await describeReservation(connection, reservationId)) },
        });
        return { logId, pending: true, reservationId };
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
        if (isStaff) {
          await recordAppliedAction(connection, {
            user, targetType: "Reservation", targetId: reservationId,
            reason: reason || "Reservation cancelled by registrar.",
            data: { kind: "cancel", ...(await describeReservation(connection, reservationId)) },
          });
        }
        return { reservationId, status: "Cancelled" };
      }

      const slot = await readSlot(connection, scheduleId);
      const toLabel = await readSlotLabel(connection, scheduleId);
      assertSlotUsable({
        slot,
        label: toLabel,
        docTypeId: reservation.DocTypeID,
        currentScheduleId: reservation.ScheduleID,
        scheduleId,
      });

      if (isStaff && await hasPendingChange(connection, reservationId)) {
        throw httpError("A change for this reservation is already waiting for admin approval.", 409);
      }
      if (isStaff) {
        const fromLabel = await readSlotLabel(connection, reservation.ScheduleID);
        const actionData = {
          kind: "reschedule",
          reservationId,
          requestItemId: reservation.RequestItemID,
          fromScheduleId: Number(reservation.ScheduleID),
          toScheduleId: scheduleId,
          from: fromLabel,
          to: toLabel,
        };
        const adminAction = user.role === "admin";
        const logId = await insertRescheduleLog(connection, {
          user,
          reservationId,
          reason: reason || "Rescheduled by administrator",
          actionData,
          approved: adminAction,
        });
        if (!adminAction) return { logId, pending: true, reservationId };
      }
      await moveReservation(connection, { ReservationID: reservationId, RequestItemID: reservation.RequestItemID }, scheduleId);
      return { reservationId, scheduleId };
    });
    return res.status(result.pending ? 202 : 200).json(result);
  } catch (error) {
    return sendError(res, error, error.status || 500);
  }
}
