import { readSlot } from "./_availability.js";
import { parseId } from "./_http.js";
import { manilaToday } from "./_dates.js";

export function httpError(message, status) {
  const error = new Error(message);
  error.status = status;
  return error;
}

export function parseActionData(value) {
  if (!value) return null;
  if (typeof value === "object") return value;
  try {
    return JSON.parse(value);
  } catch {
    return null;
  }
}

const asDate = (value) => (value instanceof Date
  ? new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Manila" }).format(value)
  : String(value).slice(0, 10));
const asTime = (value) => String(value).slice(0, 8);

export async function loadReservation(connection, reservationId) {
  const [rows] = await connection.execute(
    `SELECT rv.ReservationID, rv.ScheduleID, rv.ReservationStatus, ri.RequestItemID,
            ri.DocTypeID, rq.RequesterID
     FROM ReservationItem rv
     JOIN RequestItem ri ON ri.RequestItemID = rv.RequestItemID
     JOIN Request rq ON rq.RequestID = ri.RequestID
     WHERE rv.ReservationID = ? FOR UPDATE`,
    [reservationId],
  );
  return rows[0] || null;
}

export async function readSlotLabel(connection, scheduleId) {
  const [rows] = await connection.execute(
    "SELECT AvailableDate, SlotStart FROM Schedule WHERE ScheduleID = ?",
    [scheduleId],
  );
  return rows[0] ? { date: asDate(rows[0].AvailableDate), time: asTime(rows[0].SlotStart) } : null;
}

// Throws an HTTP-style error when the target slot cannot receive this reservation.
export function assertSlotUsable({ slot, label, docTypeId, currentScheduleId, scheduleId, now = new Date() }) {
  if (Number(scheduleId) === Number(currentScheduleId)) {
    throw httpError("Choose a different schedule slot.", 400);
  }
  if (!slot || slot.IsClosed || Number(slot.DocTypeID) !== Number(docTypeId) || slot.SlotsLeft < 1) {
    throw httpError("That slot is unavailable for this document type.", 409);
  }
  if (label && label.date < manilaToday(now)) {
    throw httpError("That date has already passed. Choose a later slot.", 409);
  }
}

export async function moveReservation(connection, reservation, scheduleId) {
  await connection.execute(
    "UPDATE ReservationItem SET ScheduleID = ? WHERE ReservationID = ?",
    [scheduleId, reservation.ReservationID],
  );
  await connection.execute(
    "UPDATE RequestItem SET RequestedScheduleID = ? WHERE RequestItemID = ?",
    [scheduleId, reservation.RequestItemID],
  );
}

export async function hasPendingChange(connection, reservationId) {
  const [rows] = await connection.execute(
    `SELECT LogID FROM ActionLog
     WHERE TargetType = 'Reservation' AND TargetID = ? AND ActionType = 'Edit' AND Status = 'Pending'
     LIMIT 1`,
    [reservationId],
  );
  return rows.length > 0;
}

// Same shape the schedule changes use: staff -> Pending (admin must review), admin -> Approved.
export async function insertRescheduleLog(connection, { user, reservationId, reason, actionData, approved }) {
  const [result] = await connection.execute(
    `INSERT INTO ActionLog
       (StaffID, AdminID, TargetType, TargetID, ActionType, Reason, Status, ReviewedAt, ActionData)
     VALUES (?, ?, 'Reservation', ?, 'Edit', ?, ?, ?, ?)`,
    [
      user.userId,
      approved ? user.userId : null,
      reservationId,
      reason,
      approved ? "Approved" : "Pending",
      approved ? new Date() : null,
      JSON.stringify(actionData),
    ],
  );
  return result.insertId;
}

// Called when an admin approves a pending reschedule in Action Logs.
// Other log types (and older logs without data) are approved without changing anything.
export async function applyApprovedReschedule(connection, log, now = new Date()) {
  const action = parseActionData(log.ActionData);
  if (action?.kind !== "reschedule") return false;

  const reservationId = parseId(action.reservationId);
  const toScheduleId = parseId(action.toScheduleId);
  if (!reservationId || reservationId !== Number(log.TargetID) || !toScheduleId) {
    throw httpError("The requested reservation change is invalid.", 409);
  }
  const reservation = await loadReservation(connection, reservationId);
  if (!reservation) throw httpError("The reservation no longer exists. Reject this action.", 409);
  if (reservation.ReservationStatus !== "Reserved") {
    throw httpError("This reservation is no longer active, so it cannot be rescheduled. Reject this action.", 409);
  }
  if (Number(reservation.ScheduleID) !== Number(action.fromScheduleId)) {
    throw httpError("The reservation changed after this was submitted. Reject it and ask staff to submit again.", 409);
  }
  const slot = await readSlot(connection, toScheduleId);
  const label = await readSlotLabel(connection, toScheduleId);
  assertSlotUsable({
    slot,
    label,
    docTypeId: reservation.DocTypeID,
    currentScheduleId: reservation.ScheduleID,
    scheduleId: toScheduleId,
    now,
  });
  await moveReservation(connection, reservation, toScheduleId);
  return true;
}

// Called when an admin approves a staff cancellation request in Action Logs.
export async function applyApprovedCancel(connection, log) {
  const action = parseActionData(log.ActionData);
  if (action?.kind !== "cancel-request") return false;
  const reservationId = parseId(action.reservationId);
  if (!reservationId || reservationId !== Number(log.TargetID)) {
    throw httpError("The requested cancellation is invalid.", 409);
  }
  const reservation = await loadReservation(connection, reservationId);
  if (!reservation) throw httpError("The reservation no longer exists. Reject this action.", 409);
  if (reservation.ReservationStatus !== "Reserved") {
    throw httpError("This reservation is no longer active, so it cannot be cancelled. Reject this action.", 409);
  }
  await connection.execute("UPDATE ReservationItem SET ReservationStatus = 'Cancelled' WHERE ReservationID = ?", [reservationId]);
  await connection.execute("UPDATE RequestItem SET ItemStatus = 'Cancelled' WHERE RequestItemID = ?", [reservation.RequestItemID]);
  return true;
}

// Records an action that has ALREADY been carried out (payment review, release, cancel).
// Staff entries are 'Pending' so the admin can acknowledge or flag them; an admin's own
// action is recorded as 'Approved'. ActionData lets the Action Logs page describe it.
export async function recordAppliedAction(connection, { user, targetType, targetId, reason, data }) {
  if (!["staff", "admin"].includes(user.role)) return null;
  const approved = user.role === "admin";
  const [result] = await connection.execute(
    `INSERT INTO ActionLog
       (StaffID, AdminID, TargetType, TargetID, ActionType, Reason, Status, ReviewedAt, ActionData)
     VALUES (?, ?, ?, ?, 'Edit', ?, ?, ?, ?)`,
    [
      user.userId,
      approved ? user.userId : null,
      targetType,
      targetId,
      String(reason || "").slice(0, 255) || "Action recorded.",
      approved ? "Approved" : "Pending",
      approved ? new Date() : null,
      JSON.stringify({ ...data, applied: true }),
    ],
  );
  return result.insertId;
}

// Who and what a reservation is about, for readable log entries.
export async function describeReservation(connection, reservationId) {
  const [rows] = await connection.execute(
    `SELECT rq.RequestID, u.FullName, dt.DocTypeName, ri.Copies, s.AvailableDate, s.SlotStart
     FROM ReservationItem rv
     JOIN RequestItem ri ON ri.RequestItemID = rv.RequestItemID
     JOIN Request rq ON rq.RequestID = ri.RequestID
     JOIN Users u ON u.UserID = rq.RequesterID
     JOIN DocumentType dt ON dt.DocTypeID = ri.DocTypeID
     JOIN Schedule s ON s.ScheduleID = rv.ScheduleID
     WHERE rv.ReservationID = ?`,
    [reservationId],
  );
  const row = rows[0];
  if (!row) return {};
  return {
    reservationId,
    requestId: row.RequestID,
    requester: row.FullName,
    document: `${row.DocTypeName} × ${row.Copies}`,
    date: asDate(row.AvailableDate),
    time: asTime(row.SlotStart),
  };
}
