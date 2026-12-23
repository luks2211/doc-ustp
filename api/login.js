import bcrypt from "bcryptjs";
import { getPool } from "./_db.js";
import { createSession, publicUser, setSessionCookie } from "./_auth.js";
import { readBody, sendError } from "./_http.js";
import { handleForgot, handleResetReview } from "./_resets.js";

const studentRoles = ["student", "alumni"];
const staffRoles = ["staff", "admin"];
const loginUserFields = `SELECT UserID, StudentID, FullName, Email, Role, AccountStatus, PasswordHash,
                                FirstName, MiddleName, LastName, Suffix, Affiliation, YearGraduated,
                                College, Degree, Course, YearLevel, RecordName, ContactNumber, Address
                         FROM Users`;

export async function findUserForLogin(pool, portal, identifier) {
  const normalizedIdentifier = identifier.trim();
  if (portal === "staff") {
    const [rows] = await pool.execute(
      `${loginUserFields} WHERE LOWER(Email) = ? LIMIT 1`,
      [normalizedIdentifier.toLowerCase()],
    );
    return rows[0];
  }

  const [rows] = await pool.execute(
    `${loginUserFields} WHERE StudentID = ? LIMIT 1`,
    [normalizedIdentifier],
  );
  return rows[0];
}

export default async function handler(req, res) {
  if (req.method === "GET" || req.method === "PATCH") return handleResetReview(req, res);
  if (req.method !== "POST") {
    res.setHeader("Allow", "GET, POST, PATCH");
    return res.status(405).json({ error: "GET, POST or PATCH only" });
  }
  try {
    const body = readBody(req);
    if (body.action === "forgot") return handleForgot(res, body);
    const { identifier, password, portal = "student" } = body;
    if (typeof identifier !== "string" || !identifier.trim() || typeof password !== "string" || !password) {
      return res.status(400).json({ error: "Enter your ID and password." });
    }
    if (!["student", "staff"].includes(portal)) {
      return res.status(400).json({ error: "Choose a valid portal." });
    }

    const user = await findUserForLogin(getPool(), portal, identifier);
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
