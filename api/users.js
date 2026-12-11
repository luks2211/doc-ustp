import bcrypt from "bcryptjs";
import { getPool } from "./_db.js";
import { requireUser } from "./_auth.js";
import { readBody, requireMethod, sendError } from "./_http.js";

const accountRoles = ["Student", "Alumni", "Staff", "Admin"];

export function validateAccountInput(body) {
  const fullName = typeof body.fullName === "string" ? body.fullName.trim() : "";
  const email = typeof body.email === "string" ? body.email.trim().toLowerCase() : "";
  const studentId = typeof body.studentId === "string" ? body.studentId.trim() : "";
  const role = typeof body.role === "string" ? body.role : "";
  const password = typeof body.password === "string" ? body.password : "";

  if (!fullName || fullName.length > 100) {
    return { error: "Enter a name no longer than 100 characters." };
  }
  if (!email || email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return { error: "Enter a valid email address." };
  }
  if (!accountRoles.includes(role)) {
    return { error: "Choose a valid account role." };
  }
  if (studentId.length > 30) {
    return { error: "Student ID must not exceed 30 characters." };
  }
  if (["Student", "Alumni"].includes(role) && !studentId) {
    return { error: "Student ID is required for student and alumni accounts." };
  }
  if (password.length < 8 || Buffer.byteLength(password, "utf8") > 72) {
    return { error: "Password must be at least 8 characters and no more than 72 bytes." };
  }

  return {
    account: {
      fullName,
      email,
      studentId: studentId || null,
      role,
      password,
    },
  };
}

export async function insertAccount(pool, account) {
  const passwordHash = await bcrypt.hash(account.password, 12);
  const [result] = await pool.execute(
    `INSERT INTO Users (StudentID, FullName, Email, PasswordHash, Role, AccountStatus)
     VALUES (?, ?, ?, ?, ?, 'Active')`,
    [account.studentId, account.fullName, account.email, passwordHash, account.role],
  );
  return result.insertId;
}

export default async function handler(req, res) {
  if (!requireMethod(req, res, "POST")) return;
  const admin = requireUser(req, res, ["admin"]);
  if (!admin) return;

  const validation = validateAccountInput(readBody(req));
  if (validation.error) return res.status(400).json({ error: validation.error });

  const pool = getPool();
  const { account } = validation;
  try {
    const [existingRows] = await pool.execute(
      "SELECT UserID FROM Users WHERE LOWER(Email) = ? OR StudentID = ? LIMIT 1",
      [account.email, account.studentId],
    );
    if (existingRows.length) {
      return res.status(409).json({ error: "That email or Student ID is already in use." });
    }

    const userId = await insertAccount(pool, account);
    return res.status(201).json({
      user: {
        UserID: userId,
        StudentID: account.studentId,
        FullName: account.fullName,
        Email: account.email,
        Role: account.role,
        AccountStatus: "Active",
      },
    });
  } catch (error) {
    if (error.code === "ER_DUP_ENTRY") {
      return res.status(409).json({ error: "That email or Student ID is already in use." });
    }
    return sendError(res, error);
  }
}
