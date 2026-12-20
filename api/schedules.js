import { getPool, withTransaction } from "./_db.js";
import { requireUser } from "./_auth.js";
import { cleanText, parseId, readBody, requireMethod, sendError } from "./_http.js";
import { manilaToday } from "./_dates.js";

export default async function handler(req, res) {
  const user = requireUser(req, res);
  if (!user) return;

  if (req.method === "GET") {
    try {
      const docTypeId = req.query?.docTypeId ? parseId(req.query.docTypeId) : null;
      if (req.query?.docTypeId && !docTypeId) {
        return res.status(400).json({ error: "Invalid document type." });
      }
      const includeClosed = req.query?.includeClosed === "true";
      if (includeClosed && !["staff", "admin"].includes(user.role)) {
        return res.status(403).json({ error: "Staff access is required." });
      }
      const clauses = [];
      const params = [];
      if (docTypeId) {
        clauses.push("a.DocTypeID = ?");
        params.push(docTypeId);
      }
      if (!includeClosed) {
        // Requesters can only pick slots that are still ahead (also used when rescheduling a missed claim).
        clauses.push("s.IsClosed = 0 AND a.SlotsLeft > 0 AND a.AvailableDate >= ?");
        params.push(manilaToday());
      }
      const where = clauses.length ? `WHERE ${clauses.join(" AND ")}` : "";
      const [rows] = await getPool().execute(
        `SELECT a.ScheduleID, a.DocTypeID, d.DocTypeName, a.AvailableDate,
                a.SlotStart, a.SlotEnd, a.MaxSlots, a.CurrentBookings,
                GREATEST(a.SlotsLeft - (
                  SELECT COUNT(*) FROM RequestItem ri
                  JOIN Request rq ON rq.RequestID = ri.RequestID
                  WHERE ri.RequestedScheduleID = a.ScheduleID
                    AND rq.PaymentStatus IN ('Pending', 'Unpaid')
                ), 0) AS SlotsLeft,
                s.IsClosed
         FROM vw_ScheduleAvailability a
         JOIN Schedule s ON s.ScheduleID = a.ScheduleID
         JOIN DocumentType d ON d.DocTypeID = a.DocTypeID
         ${where}
         ORDER BY a.AvailableDate, a.SlotStart`,
        params,
      );
      return res.status(200).json(rows);
    } catch (error) {
      return sendError(res, error);
    }
  }

  if (!requireMethod(req, res, "POST")) return;
  if (!["staff", "admin"].includes(user.role)) {
    return res.status(403).json({ error: "Staff access is required." });
  }
  const body = readBody(req);
  const scheduleId = parseId(body.scheduleId);
  const maxSlots = Number(body.maxSlots);
  const isClosed = body.isClosed === true;
  const reason = cleanText(body.reason, 255);
  if (!scheduleId || !Number.isInteger(maxSlots) || maxSlots < 1 || maxSlots > 500) {
    return res.status(400).json({ error: "Choose a schedule and a capacity between 1 and 500." });
  }
  if (!reason) return res.status(400).json({ error: "Add a reason for the schedule change." });

  try {
    const result = await withTransaction(async (connection) => {
      const [rows] = await connection.execute(
        "SELECT ScheduleID FROM Schedule WHERE ScheduleID = ? FOR UPDATE",
        [scheduleId],
      );
      if (!rows.length) {
        const error = new Error("Schedule not found.");
        error.status = 404;
        throw error;
      }
      const [bookingRows] = await connection.execute(
        "SELECT COUNT(*) AS CurrentBookings FROM ReservationItem WHERE ScheduleID = ? AND ReservationStatus = 'Reserved'",
        [scheduleId],
      );
      if (maxSlots < Number(bookingRows[0].CurrentBookings)) {
        const error = new Error("Capacity cannot be lower than the number of active reservations.");
        error.status = 409;
        throw error;
      }

      const actionData = JSON.stringify({ scheduleId, maxSlots, isClosed });
      if (user.role === "admin") {
        await connection.execute(
          "UPDATE Schedule SET MaxSlots = ?, IsClosed = ? WHERE ScheduleID = ?",
          [maxSlots, isClosed ? 1 : 0, scheduleId],
        );
      }
      const [logResult] = await connection.execute(
        `INSERT INTO ActionLog
           (StaffID, AdminID, TargetType, TargetID, ActionType, Reason, Status, ReviewedAt, ActionData)
         VALUES (?, ?, 'Schedule', ?, 'Edit', ?, ?, ?, ?)`,
        [
          user.userId,
          user.role === "admin" ? user.userId : null,
          scheduleId,
          reason,
          user.role === "admin" ? "Approved" : "Pending",
          user.role === "admin" ? new Date() : null,
          actionData,
        ],
      );
      return { logId: logResult.insertId, pending: user.role !== "admin" };
    });
    return res.status(result.pending ? 202 : 200).json(result);
  } catch (error) {
    return sendError(res, error, error.status || 500);
  }
}
