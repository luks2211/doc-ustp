// Forgot-password requests. The "_" prefix keeps this out of Vercel's function count.
import bcrypt from "bcryptjs";
import { getPool, withTransaction } from "./_db.js";
import { requireUser } from "./_auth.js";
import { cleanText, parseId, readBody, sendError } from "./_http.js";
import { validateNewPassword } from "./users.js";

// The reply is the same whether or not the ID exists, so nobody can probe for accounts.
export async function createResetRequest(pool, studentId) {
  const [users] = await pool.execute(
    "SELECT UserID FROM Users WHERE StudentID = ? AND Role IN ('Student','Alumni') AND AccountStatus = 'Active' LIMIT 1",
    [studentId],
  );
  if (!users.length) return;
  // One open request per account, however many times the button is pressed.
  await pool.execute(
    `INSERT INTO PasswordResetRequest (UserID)
     SELECT ? FROM DUAL WHERE NOT EXISTS
       (SELECT 1 FROM PasswordResetRequest WHERE UserID = ? AND Status = 'Pending')`,
    [users[0].UserID, users[0].UserID],
  );
}

export async function handleForgot(res, body) {
  const studentId = cleanText(body.studentId, 30);
  if (!studentId) return res.status(400).json({ error: "Enter your Student ID." });
  try {
    await createResetRequest(getPool(), studentId);
    return res.status(200).json({ received: true });
  } catch (error) {
    return sendError(res, error);
  }
}

// Staff and admins: list (GET) and resolve (PATCH) requests.
export async function handleResetReview(req, res) {
  const reviewer = requireUser(req, res, ["staff", "admin"]);
  if (!reviewer) return;
  try {
    if (req.method === "GET") {
      const [rows] = await getPool().execute(
        `SELECT pr.ResetID, pr.Status, pr.RequestedAt, u.StudentID, u.FullName, u.Email, u.ContactNumber,
                pr.Status = 'Pending' AS IsOpen,
                TIMESTAMPDIFF(MINUTE, NOW(), pr.RequestedAt + INTERVAL 24 HOUR) AS MinutesLeft
           FROM PasswordResetRequest pr JOIN Users u ON u.UserID = pr.UserID
          ORDER BY IsOpen DESC, pr.RequestedAt ASC LIMIT 200`,
      );
      return res.status(200).json(rows);
    }

    const body = readBody(req);
    const resetId = parseId(body.resetId);
    if (!resetId || !["complete", "reject"].includes(body.action)) {
      return res.status(400).json({ error: "Choose a request and an action." });
    }
    let hash = null;
    if (body.action === "complete") {
      const problem = validateNewPassword(body.password);
      if (problem) return res.status(400).json({ error: problem });
      hash = await bcrypt.hash(body.password, 12);
    }
    const outcome = await withTransaction(async (connection) => {
      const [rows] = await connection.execute(
        `SELECT pr.UserID, pr.Status, u.StudentID, u.Role
           FROM PasswordResetRequest pr JOIN Users u ON u.UserID = pr.UserID
          WHERE pr.ResetID = ? FOR UPDATE`,
        [resetId],
      );
      const request = rows[0];
      if (!request || request.Status !== "Pending") return { code: 409, error: "This request was already handled." };
      // Staff must never be able to take over a staff or admin account this way.
      if (!["student", "alumni"].includes(String(request.Role).toLowerCase())) {
        return { code: 403, error: "Only student and alumni passwords can be reset here." };
      }
      if (hash) {
        if (cleanText(body.studentId, 30) !== request.StudentID) {
          return { code: 400, error: "The Student ID does not match this request." };
        }
        await connection.execute("UPDATE Users SET PasswordHash = ? WHERE UserID = ?", [hash, request.UserID]);
      }
      const status = hash ? "Completed" : "Rejected";
      await connection.execute(
        "UPDATE PasswordResetRequest SET Status = ?, ResolvedAt = NOW(), ResolvedBy = ? WHERE ResetID = ?",
        [status, reviewer.userId, resetId],
      );
      return { code: 200, status };
    });
    const { code, ...payload } = outcome;
    return res.status(code).json(payload);
  } catch (error) {
    return sendError(res, error);
  }
}
