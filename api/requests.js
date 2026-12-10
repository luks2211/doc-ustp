import { getPool, withTransaction } from "./_db.js";
import { requireUser } from "./_auth.js";
import { readSlot } from "./_availability.js";
import { cleanText, parseId, readBody, requireMethod, sendError } from "./_http.js";

function groupRequests(rows) {
  const requests = new Map();
  for (const row of rows) {
    let request = requests.get(row.RequestID);
    if (!request) {
      request = {
        requestId: row.RequestID,
        dateFiled: row.DateFiled,
        paymentStatus: row.PaymentStatus,
        paymentMethod: row.PaymentMethod,
        paymentRef: row.PaymentRef,
        clearanceStatus: row.ClearanceStatus,
        requester: {
          userId: row.RequesterID,
          studentId: row.StudentID,
          fullName: row.FullName,
          email: row.Email,
        },
        items: [],
      };
      requests.set(row.RequestID, request);
    }
    if (row.RequestItemID !== null) {
      request.items.push({
        requestItemId: row.RequestItemID,
        docTypeId: row.DocTypeID,
        docTypeName: row.DocTypeName,
        processingFee: row.ProcessingFee,
        purpose: row.Purpose,
        copies: row.Copies,
        itemStatus: row.ItemStatus,
        scheduleId: row.RequestedScheduleID,
        availableDate: row.AvailableDate,
        slotStart: row.SlotStart,
      });
    }
  }
  return [...requests.values()];
}

export default async function handler(req, res) {
  const user = requireUser(req, res);
  if (!user) return;

  if (req.method === "GET") {
    try {
      const isStaff = ["staff", "admin"].includes(user.role);
      const where = isStaff ? "" : "WHERE rq.RequesterID = ?";
      const params = isStaff ? [] : [user.userId];
      const [rows] = await getPool().execute(
        `SELECT rq.RequestID, rq.RequesterID, rq.DateFiled, rq.PaymentStatus,
                rq.PaymentMethod, rq.PaymentRef, rq.ClearanceStatus,
                u.StudentID, u.FullName, u.Email,
                ri.RequestItemID, ri.DocTypeID, dt.DocTypeName, dt.ProcessingFee,
                ri.Purpose, ri.Copies, ri.ItemStatus, ri.RequestedScheduleID,
                s.AvailableDate, s.SlotStart
         FROM Request rq
         JOIN Users u ON u.UserID = rq.RequesterID
         LEFT JOIN RequestItem ri ON ri.RequestID = rq.RequestID
         LEFT JOIN DocumentType dt ON dt.DocTypeID = ri.DocTypeID
         LEFT JOIN Schedule s ON s.ScheduleID = ri.RequestedScheduleID
         ${where}
         ORDER BY rq.DateFiled DESC, rq.RequestID DESC, ri.RequestItemID`,
        params,
      );
      return res.status(200).json(groupRequests(rows));
    } catch (error) {
      return sendError(res, error);
    }
  }

  if (!requireMethod(req, res, "POST")) return;
  if (!["student", "alumni"].includes(user.role)) {
    return res.status(403).json({ error: "Only students and alumni can submit requests." });
  }
  const body = readBody(req);
  const items = Array.isArray(body.items) ? body.items : [];
  const paymentMethod = body.paymentMethod === "gcash" ? "GCash" : body.paymentMethod === "person" ? "In Person" : "";
  const paymentRef = cleanText(body.paymentRef, 30);
  const profile = body.profile && typeof body.profile === "object" ? body.profile : {};
  const firstName = cleanText(profile.firstName, 50);
  const middleName = cleanText(profile.middleName, 50);
  const lastName = cleanText(profile.lastName, 50);
  const suffix = cleanText(profile.suffix, 15);
  const studentId = cleanText(profile.studentId, 30);
  const fullName = [firstName, middleName, lastName, suffix].filter(Boolean).join(" ");
  const yearGraduated = profile.yearGraduated ? Number(profile.yearGraduated) : null;

  if (!paymentMethod || items.length < 1 || items.length > 10 || !firstName || !lastName || !studentId) {
    return res.status(400).json({ error: "Complete your student details, payment method, and at least one record." });
  }
  if (fullName.length > 100) {
    return res.status(400).json({ error: "The combined name must not exceed 100 characters." });
  }
  if (yearGraduated !== null && (!Number.isInteger(yearGraduated) || yearGraduated < 1900 || yearGraduated > 2100)) {
    return res.status(400).json({ error: "Enter a valid graduation year." });
  }
  if (paymentMethod === "GCash" && !paymentRef) {
    return res.status(400).json({ error: "Enter the GCash reference number." });
  }

  const requestedItems = [];
  for (const item of items) {
    const docTypeId = parseId(item.docTypeId);
    const scheduleId = parseId(item.scheduleId);
    const copies = Number(item.copies);
    const purpose = cleanText(item.purpose, 150);
    if (!docTypeId || !scheduleId || !Number.isInteger(copies) || copies < 1 || copies > 100 || !purpose) {
      return res.status(400).json({ error: "Each record needs a document type, available slot, purpose, and valid copy count." });
    }
    requestedItems.push({ docTypeId, scheduleId, copies, purpose });
  }

  try {
    const result = await withTransaction(async (connection) => {
      const [userRows] = await connection.execute(
        "SELECT StudentID FROM Users WHERE UserID = ? AND AccountStatus = 'Active' FOR UPDATE",
        [user.userId],
      );
      if (!userRows.length) {
        const error = new Error("Your account is not active.");
        error.status = 403;
        throw error;
      }
      if (userRows[0].StudentID && userRows[0].StudentID !== studentId) {
        const error = new Error("The Student ID does not match your account.");
        error.status = 409;
        throw error;
      }

      await connection.execute(
        `UPDATE Users
         SET StudentID = ?, FullName = ?, FirstName = ?, MiddleName = ?, LastName = ?, Suffix = ?,
             Affiliation = ?, YearGraduated = ?, College = ?, Degree = ?, Course = ?, YearLevel = ?,
             RecordName = ?, ContactNumber = ?, Address = ?
         WHERE UserID = ?`,
        [
          studentId,
          fullName,
          firstName,
          middleName || null,
          lastName,
          suffix || null,
          cleanText(profile.affiliation, 10) || null,
          yearGraduated,
          cleanText(profile.college, 150) || null,
          cleanText(profile.degree, 150) || null,
          cleanText(profile.course, 100) || null,
          cleanText(profile.yearLevel, 20) || null,
          cleanText(profile.recordName, 100) || null,
          cleanText(profile.contactNumber, 30) || null,
          cleanText(profile.address, 255) || null,
          user.userId,
        ],
      );

      const occupancy = new Map();
      for (const item of requestedItems) {
        const slot = await readSlot(connection, item.scheduleId);
        if (!slot || slot.IsClosed || Number(slot.DocTypeID) !== item.docTypeId) {
          const error = new Error("One of the selected schedule slots is no longer available.");
          error.status = 409;
          throw error;
        }
        const alreadySelected = occupancy.get(item.scheduleId) || 0;
        if (slot.SlotsLeft <= alreadySelected) {
          const error = new Error("One of the selected schedule slots has filled up.");
          error.status = 409;
          throw error;
        }
        occupancy.set(item.scheduleId, alreadySelected + 1);
      }

      const paymentStatus = paymentMethod === "GCash" ? "Pending" : "Unpaid";
      const [requestResult] = await connection.execute(
        `INSERT INTO Request (RequesterID, PaymentStatus, PaymentRef, ClearanceStatus, PaymentMethod)
         VALUES (?, ?, ?, 'Cleared', ?)`,
        [user.userId, paymentStatus, paymentMethod === "GCash" ? paymentRef : null, paymentMethod],
      );
      for (const item of requestedItems) {
        await connection.execute(
          `INSERT INTO RequestItem (RequestID, DocTypeID, Purpose, Copies, ItemStatus, RequestedScheduleID)
           VALUES (?, ?, ?, ?, 'Pending', ?)`,
          [requestResult.insertId, item.docTypeId, item.purpose, item.copies, item.scheduleId],
        );
      }
      return { requestId: requestResult.insertId };
    });
    return res.status(201).json({
      ...result,
      requestNumber: `DOC-${String(result.requestId).padStart(6, "0")}`,
    });
  } catch (error) {
    return sendError(res, error, error.status || (error.code === "ER_DUP_ENTRY" ? 409 : 500));
  }
}
