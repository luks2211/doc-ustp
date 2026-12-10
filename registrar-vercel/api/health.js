const { getPool } = require('./_db');
module.exports = async (req, res) => {
  try {
    const [rows] = await getPool().query('SELECT COUNT(*) AS users FROM Users');
    res.status(200).json({ ok: true, users: rows[0].users });
  } catch (e) {
    res.status(500).json({ ok: false, error: e.message });
  }
};
