import { test } from "node:test";
import assert from "node:assert/strict";
import { assertSlotUsable, parseActionData } from "../api/_approval.js";

const open = { IsClosed: 0, DocTypeID: 1, SlotsLeft: 5 };
const base = { slot: open, label: { date: "2026-12-30", time: "09:00:00" }, docTypeId: 1, currentScheduleId: 1, scheduleId: 2, now: new Date("2026-12-23T04:00:00Z") };

test("a free future slot of the same document type is accepted", () => {
  assert.doesNotThrow(() => assertSlotUsable(base));
});

test("the same slot, a closed slot, a full slot and another document type are refused", () => {
  assert.throws(() => assertSlotUsable({ ...base, scheduleId: 1 }), (e) => e.status === 400);
  assert.throws(() => assertSlotUsable({ ...base, slot: { ...open, IsClosed: 1 } }), (e) => e.status === 409);
  assert.throws(() => assertSlotUsable({ ...base, slot: { ...open, SlotsLeft: 0 } }), (e) => e.status === 409);
  assert.throws(() => assertSlotUsable({ ...base, slot: { ...open, DocTypeID: 2 } }), (e) => e.status === 409);
});

test("a date that has already passed in Manila is refused", () => {
  assert.throws(() => assertSlotUsable({ ...base, label: { date: "2026-12-22", time: "09:00:00" } }), (e) => /already passed/.test(e.message));
});

test("action data is read from JSON text or an object", () => {
  assert.deepEqual(parseActionData('{"kind":"reschedule"}'), { kind: "reschedule" });
  assert.equal(parseActionData("not json"), null);
});
