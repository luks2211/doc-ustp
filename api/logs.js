import { getPool, withTransaction } from "./_db.js";
import { requireUser } from "./_auth.js";
import { applyApprovedReschedule, applyApprovedCancel } from "./_approval.js";
import { buildReport, parseReportRange } from "./_report.js";
import { parseId, readBody, requireMethod, sendError } from "./_http.js";

export default async function handler(req, res) {
  const user = requireUser(req, res, ["staff", "admin"]);
  if (!user) return;

  if (req.method === "GET" && req.query?.report) {
    if (user.role !== "admin") return res.status(403).json({ error: "Only an administrator can view reports." });
    const range = parseReportRange(req.query);
    if (range.error) return res.status(400).json({ error: range.error });
    try {
      return res.status(200).json(await buildReport(getPool(), range));
    } catch (error) {
      return sendError(res, error);
    }
  }

  if (req.method === "GET") {
    try {
      const [rows] = await getPool().query(
        `SELECT l.LogID, l.StaffID, l.AdminID, l.TargetType, l.TargetID,
                l.ActionType, l.Reason, l.Status, l.LoggedAt, l.ReviewedAt, l.ActionData,
                staff.FullName AS StaffName, admin.FullName AS AdminName
         FROM ActionLog l
         JOIN Users staff ON staff.UserID = l.StaffID
         LEFT JOIN Users admin ON admin.UserID = l.AdminID
         ORDER BY l.LoggedAt DESC, l.LogID DESC`,
      );
      return res.status(200).json(rows.map((row) => ({
        logId: row.LogID,
        staffId: row.StaffID,
        adminId: row.AdminID,
        staffName: row.StaffName,
        adminName: row.AdminName,
        targetType: row.TargetType,
        targetId: row.TargetID,
        action: row.ActionType,
        reason: row.Reason,
        decision: row.Status,
        loggedAt: row.LoggedAt,
        reviewedAt: row.ReviewedAt,
        actionData: row.ActionData,
      })));
    } catch (error) {
      return sendError(res, error);
    }
  }

  if (!requireMethod(req, res, "POST")) return;
  if (user.role !== "admin") {
    return res.status(403).json({ error: "Only administrators can review action logs." });
  }
  const body = readBody(req);
  const logId = parseId(body.logId);
  const decision = body.decision;
  if (!logId || !["Approved", "Rejected"].includes(decision)) {
    return res.status(400).json({ error: "Choose an action and a valid decision." });
  }

  try {
    const result = await withTransaction(async (connection) => {
      const [rows] = await connection.execute(
        `SELECT LogID, StaffID, TargetType, TargetID, Status, ActionData
         FROM ActionLog WHERE LogID = ? FOR UPDATE`,
        [logId],
      );
      const log = rows[0];
      if (!log || log.Status !== "Pending") {
        const error = new Error("This action has already been reviewed.");
        error.status = 409;
        throw error;
      }

      // A staff member's new slot is only created once the admin approves it.
      const createData = typeof log.ActionData === "string" ? JSON.parse(log.ActionData || "null") : log.ActionData;
      if (decision === "Approved" && log.TargetType === "Schedule" && createData?.kind === "create-slot") {
        const [exists] = await connection.execute(
          "SELECT ScheduleID FROM Schedule WHERE DocTypeID = ? AND AvailableDate = ? AND SlotStart = ?",
          [createData.docTypeId, createData.date, createData.time],
        );
        if (exists.length) {
          const error = new Error("That slot already exists. Reject this request.");
          error.status = 409;
          throw error;
        }
        await connection.execute(
          "INSERT INTO Schedule (DocTypeID, CreatedByStaffID, AvailableDate, SlotStart, MaxSlots) VALUES (?, ?, ?, ?, ?)",
          [createData.docTypeId, log.StaffID, createData.date, createData.time, createData.maxSlots],
        );
      } else if (decision === "Approved" && log.TargetType === "Schedule") {
        const action = typeof log.ActionData === "string" ? JSON.parse(log.ActionData) : log.ActionData;
        const scheduleId = parseId(action?.scheduleId);
        const maxSlots = Number(action?.maxSlots);
        if (!scheduleId || scheduleId !== Number(log.TargetID) || !Number.isInteger(maxSlots) || maxSlots < 1) {
          const error = new Error("The requested schedule change is invalid.");
          error.status = 409;
          throw error;
        }
        const [scheduleRows] = await connection.execute(
          "SELECT ScheduleID FROM Schedule WHERE ScheduleID = ? FOR UPDATE",
          [scheduleId],
        );
        if (!scheduleRows.length) {
          const error = new Error("The target schedule no longer exists.");
          error.status = 409;
          throw error;
        }
        const [bookingRows] = await connection.execute(
          "SELECT COUNT(*) AS CurrentBookings FROM ReservationItem WHERE ScheduleID = ? AND ReservationStatus = 'Reserved'",
          [scheduleId],
        );
        if (maxSlots < Number(bookingRows[0].CurrentBookings)) {
          const error = new Error("Capacity cannot be lower than the active reservation count.");
          error.status = 409;
          throw error;
        }
        await connection.execute(
          "UPDATE Schedule SET MaxSlots = ?, IsClosed = ? WHERE ScheduleID = ?",
          [maxSlots, action.isClosed === true ? 1 : 0, scheduleId],
        );
      }

      // Approving a staff reschedule is what actually moves the reservation.
      if (decision === "Approved" && log.TargetType === "Reservation") {
        await applyApprovedReschedule(connection, log);
        await applyApprovedCancel(connection, log);
      }

      await connection.execute(
        "UPDATE ActionLog SET Status = ?, AdminID = ?, ReviewedAt = NOW() WHERE LogID = ?",
        [decision, user.userId, logId],
      );
      return { logId, decision };
    });
    return res.status(200).json(result);
  } catch (error) {
    return sendError(res, error, error.status || 500);
  }
}
