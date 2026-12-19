import { timingSafeEqual } from "node:crypto";
import { readSession } from "./_auth.js";
import { getPool } from "./_db.js";
import { sendError } from "./_http.js";
import { mailSettings, createGmailTransport, buildNoShowEmail, sendMail } from "./_mailer.js";
import { runNoShowNotifications } from "./_noShow.js";

function hasCronSecret(req) {
  const secret = process.env.CRON_SECRET;
  if (!secret) return false;
  const provided = Buffer.from(String(req.headers.authorization || ""));
  const expected = Buffer.from(`Bearer ${secret}`);
  return provided.length === expected.length && timingSafeEqual(provided, expected);
}

function isAdminSession(req) {
  try {
    const session = readSession(req);
    return Boolean(session) && String(session.role).toLowerCase() === "admin";
  } catch {
    return false;
  }
}

// Called every day by Vercel Cron (see vercel.json). An admin who is signed in can
// also open it in the browser:
//   /api/cron-no-show?dryRun=1   -> list who WOULD be emailed, sends nothing
//   /api/cron-no-show?test=1     -> send one sample email to the Gmail account itself
//   /api/cron-no-show            -> run the job now
export default async function handler(req, res) {
  if (!["GET", "POST"].includes(req.method)) {
    res.setHeader("Allow", "GET, POST");
    return res.status(405).json({ error: "GET or POST only" });
  }
  const fromCron = hasCronSecret(req);
  if (!fromCron && !isAdminSession(req)) {
    return res.status(401).json({ error: "Not allowed." });
  }

  try {
    const settings = mailSettings();
    const dryRun = req.query?.dryRun === "1";
    if (!settings && !dryRun) {
      return res.status(500).json({ error: "Gmail is not configured. Set GMAIL_USER and GMAIL_APP_PASSWORD." });
    }

    if (req.query?.test === "1") {
      const message = buildNoShowEmail({
        name: "Test User", document: "Transcript of Records", copies: 1,
        date: new Date().toISOString().slice(0, 10), time: "09:00:00", appUrl: settings.appUrl,
      });
      await sendMail({ to: settings.user, ...message }, settings);
      return res.status(200).json({ ok: true, testSentTo: settings.user });
    }

    const summary = await runNoShowNotifications({
      db: getPool(),
      settings: settings || {},
      transport: settings ? createGmailTransport(settings) : undefined,
      dryRun,
    });
    return res.status(200).json({ ok: true, ...summary });
  } catch (error) {
    return sendError(res, error);
  }
}
