// GET /api/schedules?docTypeId=1  -> open slots with SlotsLeft (from the view)
const { getPool } = require('./_db');
module.exports = async (req, res) => {
  try {
    const { docTypeId } = req.query;
    const sql = `SELECT * FROM vw_ScheduleAvailability
                 WHERE SlotsLeft > 0 ${docTypeId ? 'AND DocTypeID = ?' : ''}
                 ORDER BY AvailableDate, SlotStart`;
    const [rows] = await getPool().query(sql, docTypeId ? [docTypeId] : []);
    res.status(200).json(rows);
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
};
