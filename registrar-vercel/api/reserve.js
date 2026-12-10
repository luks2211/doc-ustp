// POST /api/reserve {requestItemId, scheduleId}
// The database triggers enforce: Paid + Cleared, matching document type,
// one active reservation per item, and the MaxSlots limit.
const { getPool } = require('./_db');
module.exports = async (req, res) => {
  if (req.method !== 'POST') return res.status(405).json({ error: 'POST only' });
  try {
    const { requestItemId, scheduleId } = req.body || {};
    const [r] = await getPool().query(
      "INSERT INTO ReservationItem (RequestItemID, ScheduleID, ReservationStatus) VALUES (?,?,'Reserved')",
      [requestItemId, scheduleId]
    );
    res.status(201).json({ ReservationID: r.insertId });
  } catch (e) {
    res.status(400).json({ error: e.sqlMessage || e.message });
  }
};
