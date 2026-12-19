import { test } from "node:test";
import assert from "node:assert/strict";
import { buildNoShowEmail, mailSettings } from "../api/_mailer.js";
import { manilaToday, runNoShowNotifications } from "../api/_noShow.js";

const row = {
  ReservationID: 7, RequestItemID: 3, AvailableDate: "2026-12-07", SlotStart: "09:00:00",
  Copies: 2, DocTypeName: "Transcript of Records", UserID: 1, FullName: "Juan Dela Cruz", Email: "juan@example.com",
};

function fakeDb(rows) {
  const calls = [];
  return {
    calls,
    async query(sql, params) {
      calls.push({ sql, params });
      return /^\s*SELECT/i.test(sql) ? [rows] : [{ affectedRows: 1 }];
    },
  };
}
const settings = { user: "registrar@gmail.com", pass: "x", fromName: "DocUSTP", appUrl: "https://docustp.example" };

test("manilaToday uses the Asia/Manila calendar day", () => {
  assert.equal(manilaToday(new Date("2026-12-18T17:00:00Z")), "2026-12-19");
  assert.equal(manilaToday(new Date("2026-12-18T15:59:00Z")), "2026-12-18");
});

test("mailSettings needs both Gmail address and app password and strips spaces", () => {
  assert.equal(mailSettings({ GMAIL_USER: "a@gmail.com" }), null);
  assert.equal(mailSettings({ GMAIL_USER: "a@gmail.com", GMAIL_APP_PASSWORD: "abcd efgh ijkl mnop" }).pass, "abcdefghijklmnop");
});

test("no-show email names the document, schedule and escapes html", () => {
  const mail = buildNoShowEmail({ name: "<b>Eve</b>", document: "Diploma", copies: 1, date: "2026-12-07", time: "13:00:00", appUrl: "https://x.test" });
  assert.match(mail.subject, /did not claim your Diploma/);
  assert.match(mail.text, /Monday, December 7, 2026, 1:00 PM/);
  assert.match(mail.text, /Reservations/);
  assert.ok(!mail.html.includes("<b>Eve</b>"));
  assert.match(mail.html, /&lt;b&gt;Eve/);
});

test("sends one email per missed reservation and marks it notified", async () => {
  const db = fakeDb([row]);
  const sent = [];
  const transport = { sendMail: async (m) => { sent.push(m); } };
  const summary = await runNoShowNotifications({ db, settings, transport, now: new Date("2026-12-19T01:00:00Z") });
  assert.equal(summary.sent, 1);
  assert.equal(sent[0].to, "juan@example.com");
  assert.equal(sent[0].from, '"DocUSTP" <registrar@gmail.com>');
  assert.deepEqual(db.calls[0].params.slice(0, 1), ["2026-12-19"]);
  assert.match(db.calls[1].sql, /UPDATE ReservationItem SET NoShowNotifiedAt/);
  assert.deepEqual(db.calls[1].params, [7]);
});

test("dry run sends nothing and marks nothing", async () => {
  const db = fakeDb([row]);
  const transport = { sendMail: async () => { throw new Error("must not send"); } };
  const summary = await runNoShowNotifications({ db, settings, transport, dryRun: true });
  assert.equal(summary.found, 1);
  assert.equal(summary.sent, 0);
  assert.equal(db.calls.length, 1);
});

test("a failed email is not marked, so it is retried next run", async () => {
  const db = fakeDb([row, { ...row, ReservationID: 8, Email: "b@example.com" }]);
  let n = 0;
  const transport = { sendMail: async () => { if (++n === 1) throw new Error("smtp down"); } };
  const summary = await runNoShowNotifications({ db, settings, transport });
  assert.equal(summary.failed, 1);
  assert.equal(summary.sent, 1);
  const updates = db.calls.filter((c) => /UPDATE/.test(c.sql));
  assert.equal(updates.length, 1);
  assert.deepEqual(updates[0].params, [8]);
});
