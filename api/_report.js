import { manilaToday } from "./_dates.js";

const DATE = /^\d{4}-\d{2}-\d{2}$/;

function addDays(date, days) {
  const d = new Date(`${date}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

// from/to are Manila dates (inclusive). Default: the last 30 days.
export function parseReportRange(query = {}, today = manilaToday()) {
  const to = DATE.test(String(query.to || "")) ? String(query.to) : today;
  const from = DATE.test(String(query.from || "")) ? String(query.from) : addDays(to, -29);
  if (from > to) return { error: "The start date must be on or before the end date." };
  if (Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`) > 800 * 86400000) {
    return { error: "Choose a range of at most about two years." };
  }
  return { from, to };
}

export function showRate(claimed, notClaimed) {
  const total = Number(claimed) + Number(notClaimed);
  return total ? Math.round((Number(claimed) / total) * 1000) / 10 : null;
}

export async function buildReport(pool, { from, to }, today = manilaToday()) {
  const range = [`${from} 00:00:00`, `${addDays(to, 1)} 00:00:00`];
  const inRange = "rq.DateFiled >= ? AND rq.DateFiled < ?";

  const [[summary]] = await pool.execute(
    `SELECT COUNT(DISTINCT rq.RequestID) AS requests,
            COUNT(DISTINCT CASE WHEN rq.PaymentStatus = 'Paid' THEN rq.RequestID END) AS paidRequests,
            COALESCE(SUM(CASE WHEN rq.PaymentStatus = 'Paid' THEN dt.ProcessingFee * ri.Copies END), 0) AS gross
     FROM Request rq
     JOIN RequestItem ri ON ri.RequestID = rq.RequestID
     JOIN DocumentType dt ON dt.DocTypeID = ri.DocTypeID
     WHERE ${inRange}`,
    range,
  );
  const [[refunds]] = await pool.execute(
    `SELECT COUNT(*) AS refunds, COALESCE(SUM(f.Amount), 0) AS amount
     FROM Refund f
     JOIN RequestItem ri ON ri.RequestItemID = f.RequestItemID
     JOIN Request rq ON rq.RequestID = ri.RequestID
     WHERE f.Status = 'Approved' AND ${inRange}`,
    range,
  );
  const [byDoc] = await pool.execute(
    `SELECT dt.DocTypeName AS name, COUNT(*) AS items, SUM(ri.Copies) AS copies,
            COALESCE(SUM(CASE WHEN rq.PaymentStatus = 'Paid' THEN dt.ProcessingFee * ri.Copies END), 0) AS revenue
     FROM RequestItem ri
     JOIN Request rq ON rq.RequestID = ri.RequestID
     JOIN DocumentType dt ON dt.DocTypeID = ri.DocTypeID
     WHERE ${inRange}
     GROUP BY dt.DocTypeID, dt.DocTypeName
     ORDER BY items DESC, name`,
    range,
  );
  const [attendance] = await pool.execute(
    `SELECT rv.ReservationStatus AS status, (s.AvailableDate < ?) AS past, COUNT(*) AS n
     FROM ReservationItem rv
     JOIN Schedule s ON s.ScheduleID = rv.ScheduleID
     JOIN RequestItem ri ON ri.RequestItemID = rv.RequestItemID
     JOIN Request rq ON rq.RequestID = ri.RequestID
     WHERE ${inRange}
     GROUP BY rv.ReservationStatus, past`,
    [today, ...range],
  );
  const [byDay] = await pool.execute(
    `SELECT DATE_FORMAT(rq.DateFiled, '%Y-%m-%d') AS day, COUNT(DISTINCT rq.RequestID) AS requests,
            COALESCE(SUM(CASE WHEN rq.PaymentStatus = 'Paid' THEN dt.ProcessingFee * ri.Copies END), 0) AS revenue
     FROM Request rq
     JOIN RequestItem ri ON ri.RequestID = rq.RequestID
     JOIN DocumentType dt ON dt.DocTypeID = ri.DocTypeID
     WHERE ${inRange}
     GROUP BY day ORDER BY day`,
    range,
  );

  let claimed = 0, notClaimed = 0, upcoming = 0, cancelled = 0;
  for (const row of attendance) {
    const n = Number(row.n);
    if (row.status === "Claimed") claimed += n;
    else if (row.status === "Archived" || (row.status === "Reserved" && Number(row.past))) notClaimed += n;
    else if (row.status === "Reserved") upcoming += n;
    else if (row.status === "Cancelled") cancelled += n;
  }
  const gross = Number(summary.gross);
  const refunded = Number(refunds.amount);
  return {
    from, to,
    requests: Number(summary.requests),
    paidRequests: Number(summary.paidRequests),
    gross, refunded, refundCount: Number(refunds.refunds), net: gross - refunded,
    byDoc: byDoc.map((r) => ({ name: r.name, items: Number(r.items), copies: Number(r.copies), revenue: Number(r.revenue) })),
    byDay: byDay.map((r) => ({ day: r.day, requests: Number(r.requests), revenue: Number(r.revenue) })),
    attendance: { claimed, notClaimed, upcoming, cancelled, showRate: showRate(claimed, notClaimed) },
  };
}
