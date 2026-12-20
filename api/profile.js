import bcrypt from "bcryptjs";
import { getPool } from "./_db.js";
import { requireUser } from "./_auth.js";
import { validateNewPassword } from "./users.js";
import { cleanText, readBody, requireMethod, sendError } from "./_http.js";

const PROFILE_QUERY = `SELECT UserID, StudentID, FullName, Email, Role, AccountStatus,
  FirstName, MiddleName, LastName, Suffix, Affiliation, YearGraduated,
  College, Degree, Course, YearLevel, RecordName, ContactNumber, Address
  FROM Users WHERE UserID = ?`;

export default async function handler(req, res) {
  const session = requireUser(req, res);
  if (!session) return;

  if (req.method === "GET") {
    try {
      const [rows] = await getPool().execute(PROFILE_QUERY, [session.userId]);
      if (!rows.length) return res.status(404).json({ error: "Account not found." });
      return res.status(200).json({ user: rows[0] });
    } catch (error) {
      return sendError(res, error);
    }
  }
  if (req.method === "POST") {
    const { currentPassword, newPassword } = readBody(req);
    const problem = validateNewPassword(newPassword);
    if (typeof currentPassword !== "string" || !currentPassword) {
      return res.status(400).json({ error: "Enter your current password." });
    }
    if (problem) return res.status(400).json({ error: problem });
    if (newPassword === currentPassword) {
      return res.status(400).json({ error: "Choose a password different from the current one." });
    }
    try {
      const [rows] = await getPool().execute("SELECT PasswordHash FROM Users WHERE UserID = ? AND AccountStatus = 'Active'", [session.userId]);
      if (!rows.length || !(await bcrypt.compare(currentPassword, rows[0].PasswordHash))) {
        return res.status(403).json({ error: "Your current password is not correct." });
      }
      const hash = await bcrypt.hash(newPassword, 12);
      await getPool().execute("UPDATE Users SET PasswordHash = ? WHERE UserID = ?", [hash, session.userId]);
      return res.status(200).json({ ok: true });
    } catch (error) {
      return sendError(res, error);
    }
  }
  if (!requireMethod(req, res, "PUT")) return;

  const body = readBody(req);
  const firstName = cleanText(body.firstName, 50);
  const middleName = cleanText(body.middleName, 50);
  const lastName = cleanText(body.lastName, 50);
  const suffix = cleanText(body.suffix, 15);
  const studentId = cleanText(body.studentId, 30);
  const yearGraduated = body.yearGraduated ? Number(body.yearGraduated) : null;
  const studentRole = ["student", "alumni"].includes(session.role);
  const fullName = [firstName, middleName, lastName, suffix].filter(Boolean).join(" ");
  if (!firstName || !lastName || (studentRole && !studentId)) {
    return res.status(400).json({ error: "First name and last name are required; students and alumni also need a Student ID." });
  }
  if (fullName.length > 100) {
    return res.status(400).json({ error: "The combined name must not exceed 100 characters." });
  }
  if (yearGraduated !== null && (!Number.isInteger(yearGraduated) || yearGraduated < 1900 || yearGraduated > 2100)) {
    return res.status(400).json({ error: "Enter a valid graduation year." });
  }
  try {
    await getPool().execute(
      `UPDATE Users
       SET StudentID = COALESCE(?, StudentID), FullName = ?, FirstName = ?, MiddleName = ?, LastName = ?, Suffix = ?,
           Affiliation = ?, YearGraduated = ?, College = ?, Degree = ?, Course = ?, YearLevel = ?,
           RecordName = ?, ContactNumber = ?, Address = ?
       WHERE UserID = ? AND AccountStatus = 'Active'`,
      [
        studentId || null,
        fullName,
        firstName,
        middleName || null,
        lastName,
        suffix || null,
        cleanText(body.affiliation, 10) || null,
        yearGraduated,
        cleanText(body.college, 150) || null,
        cleanText(body.degree, 150) || null,
        cleanText(body.course, 100) || null,
        cleanText(body.yearLevel, 20) || null,
        cleanText(body.recordName, 100) || null,
        cleanText(body.contactNumber, 30) || null,
        cleanText(body.address, 255) || null,
        session.userId,
      ],
    );
    const [rows] = await getPool().execute(PROFILE_QUERY, [session.userId]);
    return res.status(200).json({ user: rows[0] });
  } catch (error) {
    return sendError(res, error, error.code === "ER_DUP_ENTRY" ? 409 : 500);
  }
}
