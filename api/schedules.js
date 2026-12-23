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
  if (body.action === "create") return createSlot(req, res, user, body);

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

// Add a new claim slot (one hour long). Admin: created at once. Staff: waits in Action Logs for approval.
export function parseNewSlot(body, today) {
  const docTypeId = parseId(body.docTypeId);
  const date = typeof body.date === "string" ? body.date : "";
  const time = typeof body.time === "string" ? body.time : "";
  const maxSlots = Number(body.maxSlots);
  if (!docTypeId) return { error: "Choose a document type." };
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || Number.isNaN(Date.parse(`${date}T00:00:00Z`))) {
    return { error: "Choose a valid date." };
  }
  if (date < today) return { error: "The date cannot be in the past." };
  if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(time)) return { error: "Choose a valid start time." };
  if (!Number.isInteger(maxSlots) || maxSlots < 1 || maxSlots > 50) {
    return { error: "Capacity must be a whole number from 1 to 50." };
  }
  return { slot: { docTypeId, date, time: `${time}:00`, maxSlots } };
}

async function createSlot(req, res, user, body) {
  const parsed = parseNewSlot(body, manilaToday());
  if (parsed.error) return res.status(400).json({ error: parsed.error });
  const { slot } = parsed;
  const isAdmin = user.role === "admin";
  const reason = cleanText(body.reason, 255);
  if (!isAdmin && !reason) return res.status(400).json({ error: "Add a reason for the new schedule slot." });

  try {
    const result = await withTransaction(async (connection) => {
      const [types] = await connection.execute("SELECT DocTypeName FROM DocumentType WHERE DocTypeID = ?", [slot.docTypeId]);
      if (!types.length) {
        const error = new Error("Document type not found.");
        error.status = 404;
        throw error;
      }
      const [dupes] = await connection.execute(
        "SELECT ScheduleID FROM Schedule WHERE DocTypeID = ? AND AvailableDate = ? AND SlotStart = ?",
        [slot.docTypeId, slot.date, slot.time],
      );
      if (dupes.length) {
        const error = new Error("That document already has a slot on this date and time.");
        error.status = 409;
        throw error;
      }
      const label = `${types[0].DocTypeName} · ${slot.date} ${slot.time.slice(0, 5)} · capacity ${slot.maxSlots}`;
      let targetId = slot.docTypeId;
      if (isAdmin) {
        const [inserted] = await connection.execute(
          "INSERT INTO Schedule (DocTypeID, CreatedByStaffID, AvailableDate, SlotStart, MaxSlots) VALUES (?, ?, ?, ?, ?)",
          [slot.docTypeId, user.userId, slot.date, slot.time, slot.maxSlots],
        );
        targetId = inserted.insertId;
      }
      const [logResult] = await connection.execute(
        `INSERT INTO ActionLog
           (StaffID, AdminID, TargetType, TargetID, ActionType, Reason, Status, ReviewedAt, ActionData)
         VALUES (?, ?, 'Schedule', ?, 'Add', ?, ?, ?, ?)`,
        [
          user.userId,
          isAdmin ? user.userId : null,
          targetId,
          `New slot: ${label}${reason ? ` — ${reason}` : ""}`.slice(0, 255),
          isAdmin ? "Approved" : "Pending",
          isAdmin ? new Date() : null,
          JSON.stringify({ kind: "create-slot", ...slot }),
        ],
      );
      return { logId: logResult.insertId, pending: !isAdmin, scheduleId: isAdmin ? targetId : null };
    });
    return res.status(result.pending ? 202 : 201).json(result);
  } catch (error) {
    return sendError(res, error, error.status || (error.code === "ER_DUP_ENTRY" ? 409 : 500));
  }
}
