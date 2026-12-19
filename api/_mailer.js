import nodemailer from "nodemailer";

// Gmail needs a Google "App password" (Google Account -> Security -> 2-Step
// Verification -> App passwords). Never use the normal Gmail password here.
export function mailSettings(env = process.env) {
  const user = String(env.GMAIL_USER || "").trim();
  const pass = String(env.GMAIL_APP_PASSWORD || "").replace(/\s+/g, "");
  if (!user || !pass) return null;
  return {
    user,
    pass,
    fromName: String(env.MAIL_FROM_NAME || "DocUSTP Registrar").trim(),
    appUrl: String(env.APP_URL || "").trim().replace(/\/+$/, ""),
  };
}

export function createGmailTransport(settings) {
  return nodemailer.createTransport({
    service: "gmail",
    auth: { user: settings.user, pass: settings.pass },
  });
}

const escapeHtml = (value) => String(value ?? "").replace(/[&<>"']/g, (c) => (
  { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]
));

function formatDate(value) {
  const text = value instanceof Date ? value.toISOString().slice(0, 10) : String(value).slice(0, 10);
  const date = new Date(`${text}T00:00:00Z`);
  return date.toLocaleDateString("en-PH", { weekday: "long", year: "numeric", month: "long", day: "numeric", timeZone: "UTC" });
}

function formatTime(value) {
  const [hours, minutes] = String(value).split(":").map(Number);
  const suffix = hours >= 12 ? "PM" : "AM";
  return `${hours % 12 || 12}:${String(minutes).padStart(2, "0")} ${suffix}`;
}

export function buildNoShowEmail({ name, document, copies, date, time, appUrl }) {
  const who = name || "Student";
  const when = `${formatDate(date)}, ${formatTime(time)}`;
  const link = appUrl ? `${appUrl}/student-login` : "";
  const subject = `DocUSTP: you did not claim your ${document}`;
  const text = [
    `Hello ${who},`,
    "",
    `Our records show that you did not claim your ${document}${copies > 1 ? ` (${copies} copies)` : ""} on your reserved schedule: ${when}.`,
    "",
    "If you still need the document, please sign in to DocUSTP, open Reservations and choose a new claim slot.",
    link ? `Sign in: ${link}` : "",
    "",
    "Registrar's Office",
    "(This is an automated message. Please do not reply.)",
  ].filter((line, index, all) => line !== "" || all[index - 1] !== "").join("\n");
  const html = `
    <div style="font-family:Arial,Helvetica,sans-serif;font-size:15px;color:#1b2a4a;max-width:520px">
      <p>Hello ${escapeHtml(who)},</p>
      <p>Our records show that you did <strong>not claim</strong> your <strong>${escapeHtml(document)}</strong>${copies > 1 ? ` (${Number(copies)} copies)` : ""}
      on your reserved schedule:</p>
      <p style="background:#fff7e0;border-left:4px solid #f4b223;padding:10px 14px">${escapeHtml(when)}</p>
      <p>If you still need the document, please sign in to DocUSTP, open <strong>Reservations</strong> and choose a new claim slot.</p>
      ${link ? `<p><a href="${escapeHtml(link)}" style="background:#f4b223;color:#1b2a4a;padding:10px 18px;border-radius:6px;text-decoration:none;font-weight:bold">Sign in to DocUSTP</a></p>` : ""}
      <p style="color:#6b7280;font-size:13px">Registrar's Office<br>This is an automated message. Please do not reply.</p>
    </div>`;
  return { subject, text, html };
}

export async function sendMail({ to, subject, text, html }, settings, transport = createGmailTransport(settings)) {
  return transport.sendMail({
    from: `"${settings.fromName}" <${settings.user}>`,
    to,
    subject,
    text,
    html,
  });
}
