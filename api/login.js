import bcrypt from "bcryptjs";
import { getPool } from "./_db.js";
import { createSession, publicUser, setSessionCookie } from "./_auth.js";
import { readBody, requireMethod, sendError } from "./_http.js";

const studentRoles = ["student", "alumni"];
const staffRoles = ["staff", "admin"];

export default async function handler(req, res) {
  if (!requireMethod(req, res, "POST")) return;
  try {
    const { identifier, password, portal = "student" } = readBody(req);
    if (typeof identifier !== "string" || !identifier.trim() || typeof password !== "string" || !password) {
      return res.status(400).json({ error: "Enter your Student ID or email and password." });
    }
    if (!["student", "staff"].includes(portal)) {
      return res.status(400).json({ error: "Choose a valid portal." });
    }

    const [rows] = await getPool().execute(
      `SELECT UserID, StudentID, FullName, Email, Role, AccountStatus, PasswordHash,
              FirstName, MiddleName, LastName, Suffix, Affiliation, YearGraduated,
              College, Degree, Course, YearLevel, RecordName, ContactNumber, Address
       FROM Users WHERE StudentID = ? OR Email = ? LIMIT 1`,
      [identifier.trim(), identifier.trim().toLowerCase()],
    );
    const user = rows[0];
    if (!user || !(await bcrypt.compare(password, user.PasswordHash))) {
      return res.status(401).json({ error: "The sign-in details are not valid." });
    }
    if (user.AccountStatus !== "Active") {
      return res.status(403).json({ error: "This account is not active. Contact the Registrar’s Office." });
    }
    const acceptedRoles = portal === "student" ? studentRoles : staffRoles;
    if (!acceptedRoles.includes(String(user.Role).toLowerCase())) {
      return res.status(403).json({ error: "This account cannot access the selected portal." });
    }

    setSessionCookie(res, createSession(user.UserID, String(user.Role).toLowerCase()));
    return res.status(200).json({ user: publicUser(user) });
  } catch (error) {
    return sendError(res, error);
  }
}
