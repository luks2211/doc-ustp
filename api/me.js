import { getPool } from "./_db.js";
import { readSession, publicUser } from "./_auth.js";
import { requireMethod, sendError } from "./_http.js";

export default async function handler(req, res) {
  if (!requireMethod(req, res, "GET")) return;
  // /api/health is rewritten here (vercel.json) to stay under the Hobby plan's 12-function limit.
  if (req.query?.health !== undefined) {
    try {
      await getPool().query("SELECT 1");
      return res.status(200).json({ ok: true });
    } catch (error) {
      return sendError(res, error);
    }
  }
  const session = readSession(req);
  if (!session) return res.status(401).json({ error: "Please sign in to continue." });
  try {
    const [rows] = await getPool().execute(
      `SELECT UserID, StudentID, FullName, Email, Role, AccountStatus,
              FirstName, MiddleName, LastName, Suffix, Affiliation, YearGraduated,
              College, Degree, Course, YearLevel, RecordName, ContactNumber, Address
       FROM Users WHERE UserID = ? AND AccountStatus = 'Active'`,
      [session.userId],
    );
    if (!rows.length) return res.status(401).json({ error: "This account is not active." });
    return res.status(200).json({ user: publicUser(rows[0]) });
  } catch (error) {
    return sendError(res, error);
  }
}
