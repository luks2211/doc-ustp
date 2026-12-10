// GET  /api/doctypes                       -> list document types (anyone)
// POST /api/doctypes  {adminId, password, DocTypeName, Requirements, ProcessingFee}
//      -> ADMIN ONLY (business rule: only an admin maintains document types)
const bcrypt = require('bcryptjs');
const { getPool } = require('./_db');

module.exports = async (req, res) => {
  const db = getPool();
  try {
    if (req.method === 'GET') {
      const [rows] = await db.query('SELECT * FROM DocumentType ORDER BY DocTypeName');
      return res.status(200).json(rows);
    }
    if (req.method === 'POST') {
      const { email, password, DocTypeName, Requirements, ProcessingFee } = req.body || {};
      const [u] = await db.query(
        "SELECT PasswordHash FROM Users WHERE Email = ? AND Role = 'Admin' AND AccountStatus = 'Active'",
        [email]
      );
      if (!u.length || !(await bcrypt.compare(password || '', u[0].PasswordHash))) {
        return res.status(403).json({ error: 'Admin credentials required' });
      }
      const [r] = await db.query(
        'INSERT INTO DocumentType (DocTypeName, Requirements, ProcessingFee) VALUES (?,?,?)',
        [DocTypeName, Requirements || null, ProcessingFee]
      );
      return res.status(201).json({ DocTypeID: r.insertId });
    }
    res.status(405).json({ error: 'Method not allowed' });
  } catch (e) {
    res.status(400).json({ error: e.sqlMessage || e.message });
  }
};
