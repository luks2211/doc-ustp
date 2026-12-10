export async function readSlot(connection, scheduleId) {
  const [scheduleRows] = await connection.execute(
    "SELECT ScheduleID, DocTypeID, MaxSlots, IsClosed FROM Schedule WHERE ScheduleID = ? FOR UPDATE",
    [scheduleId],
  );
  const schedule = scheduleRows[0];
  if (!schedule) return null;

  const [availabilityRows] = await connection.execute(
    "SELECT CurrentBookings, SlotsLeft FROM vw_ScheduleAvailability WHERE ScheduleID = ?",
    [scheduleId],
  );
  const availability = availabilityRows[0];
  if (!availability) return null;

  const [pendingRows] = await connection.execute(
    `SELECT COUNT(*) AS PendingRequests
     FROM RequestItem ri JOIN Request rq ON rq.RequestID = ri.RequestID
     WHERE ri.RequestedScheduleID = ? AND rq.PaymentStatus IN ('Pending', 'Unpaid')`,
    [scheduleId],
  );
  return {
    ...schedule,
    CurrentBookings: Number(availability.CurrentBookings),
    SlotsLeft: Math.max(0, Number(availability.SlotsLeft) - Number(pendingRows[0].PendingRequests)),
  };
}
