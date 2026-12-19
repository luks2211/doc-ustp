-- Run ONCE in the `railway` database (DBeaver: Alt+X).

-- 1) Remembers which missed reservations already got a "not claimed" email,
--    so the daily job never emails the same reservation twice.
ALTER TABLE ReservationItem
  ADD COLUMN NoShowNotifiedAt DATETIME NULL;

-- 2) Skip the backlog: reservations whose claim date is ALREADY over today are
--    marked as notified, so the first run does not email old/sample accounts.
--    Delete this statement if you want those old reservations emailed too.
UPDATE ReservationItem rs
  JOIN Schedule s ON s.ScheduleID = rs.ScheduleID
   SET rs.NoShowNotifiedAt = NOW()
 WHERE rs.ReservationStatus = 'Reserved'
   AND s.AvailableDate < CURDATE();

-- To re-send for one reservation during a demo:
--   UPDATE ReservationItem SET NoShowNotifiedAt = NULL WHERE ReservationID = 123;
