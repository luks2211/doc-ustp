import { buildNoShowEmail, sendMail } from "./_mailer.js";

// The database stores claim dates/times as plain Manila local values, so "today"
// must be computed in Asia/Manila, not in the server's (UTC) clock.
export function manilaToday(now = new Date()) {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Manila", year: "numeric", month: "2-digit", day: "2-digit",
  }).format(now);
}

// A reservation counts as missed once its claim DATE is over and it is still
// "Reserved" (staff mark it Claimed on the day). Waiting until the next day gives
// staff the whole claim day to record the claim before anyone is emailed.
export async function findMissedReservations(db, today, limit = 100) {
  const [rows] = await db.query(
    `SELECT rs.ReservationID, rs.RequestItemID, s.AvailableDate, s.SlotStart,
            ri.Copies, d.DocTypeName, u.UserID, u.FullName, u.Email
       FROM ReservationItem rs
       JOIN RequestItem ri ON ri.RequestItemID = rs.RequestItemID
       JOIN Request r      ON r.RequestID = ri.RequestID
       JOIN Users u        ON u.UserID = r.RequesterID
       JOIN DocumentType d ON d.DocTypeID = ri.DocTypeID
       JOIN Schedule s     ON s.ScheduleID = rs.ScheduleID
      WHERE rs.ReservationStatus = 'Reserved'
        AND rs.NoShowNotifiedAt IS NULL
        AND ri.ItemStatus <> 'Claimed'
        AND s.AvailableDate < ?
        AND u.AccountStatus = 'Active'
        AND u.Email IS NOT NULL AND u.Email <> ''
      ORDER BY s.AvailableDate, s.SlotStart, rs.ReservationID
      LIMIT ?`,
    [today, limit],
  );
  return rows;
}

export async function runNoShowNotifications({ db, settings, transport, now = new Date(), dryRun = false, limit = 100 }) {
  const today = manilaToday(now);
  const rows = await findMissedReservations(db, today, limit);
  const summary = { today, found: rows.length, sent: 0, failed: 0, dryRun, items: [] };

  for (const row of rows) {
    const item = { reservationId: row.ReservationID, to: row.Email, document: row.DocTypeName };
    if (dryRun) { item.status = "would send"; summary.items.push(item); continue; }
    try {
      const message = buildNoShowEmail({
        name: row.FullName, document: row.DocTypeName, copies: row.Copies,
        date: row.AvailableDate, time: row.SlotStart, appUrl: settings.appUrl,
      });
      await sendMail({ to: row.Email, ...message }, settings, transport);
      // Mark only after the email left, so a failed send is retried on the next run.
      await db.query(
        `UPDATE ReservationItem SET NoShowNotifiedAt = NOW()
          WHERE ReservationID = ? AND NoShowNotifiedAt IS NULL`,
        [row.ReservationID],
      );
      item.status = "sent";
      summary.sent += 1;
    } catch (error) {
      console.error("No-show email failed", row.ReservationID, error.message);
      item.status = "failed";
      item.error = error.message;
      summary.failed += 1;
    }
    summary.items.push(item);
  }
  return summary;
}
