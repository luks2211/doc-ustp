import { readSlot } from "./_availability.js";

function fail(message, status) {
  const error = new Error(message);
  error.status = status;
  return error;
}

// Moves an active reservation to a new schedule slot. Must run inside a transaction.
export async function applyReschedule(connection, reservationId, scheduleId) {
  const [rows] = await connection.execute(
    `SELECT rv.ReservationID, rv.ScheduleID, rv.ReservationStatus, ri.RequestItemID, ri.DocTypeID, rq.PaymentStatus, rq.RequestID
     FROM ReservationItem rv
     JOIN RequestItem ri ON ri.RequestItemID = rv.RequestItemID
     JOIN Request rq ON rq.RequestID = ri.RequestID
     WHERE rv.ReservationID = ? FOR UPDATE`,
    [reservationId],
  );
  const reservation = rows[0];
  if (!reservation) throw fail("Reservation not found.", 404);
  const wasCancelled = reservation.ReservationStatus === "Cancelled";
  if (reservation.ReservationStatus !== "Reserved" && !wasCancelled) {
    throw fail("Only active or cancelled reservations can be rescheduled.", 409);
  }
  if (wasCancelled && reservation.PaymentStatus !== "Paid") throw fail("Only paid requests can be rebooked.", 409);
  if (wasCancelled) {
    const [refunds] = await connection.execute(
      "SELECT RefundID FROM RefundRequest WHERE RequestID = ? AND Status IN ('Pending', 'Approved')",
      [reservation.RequestID],
    );
    if (refunds.length) throw fail("This request has a refund, so it cannot be rescheduled.", 409);
  }
  if (!wasCancelled && scheduleId === Number(reservation.ScheduleID)) throw fail("Choose a different schedule slot.", 400);

  const slot = await readSlot(connection, scheduleId);
  if (!slot || slot.IsClosed || Number(slot.DocTypeID) !== Number(reservation.DocTypeID) || slot.SlotsLeft < 1) {
    throw fail("That slot is unavailable for this document type.", 409);
  }
  await connection.execute(
    "UPDATE ReservationItem SET ScheduleID = ?, ReservationStatus = 'Reserved' WHERE ReservationID = ?",
    [scheduleId, reservationId],
  );
  await connection.execute(
    "UPDATE RequestItem SET RequestedScheduleID = ?, ItemStatus = 'Ready for Claiming' WHERE RequestItemID = ?",
    [scheduleId, reservation.RequestItemID],
  );
}
