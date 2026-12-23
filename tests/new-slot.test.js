import test from "node:test";
import assert from "node:assert/strict";
import { parseNewSlot } from "../api/schedules.js";

const today = "2026-12-23";
const ok = { docTypeId: 1, date: "2026-12-24", time: "09:30", maxSlots: 30 };

test("accepts a valid new slot", () => {
  const r = parseNewSlot(ok, today);
  assert.deepEqual(r.slot, { docTypeId: 1, date: "2026-12-24", time: "09:30:00", maxSlots: 30 });
});
test("rejects past dates, bad times and bad capacity", () => {
  assert.ok(parseNewSlot({ ...ok, date: "2026-12-22" }, today).error);
  assert.ok(parseNewSlot({ ...ok, time: "25:00" }, today).error);
  assert.ok(parseNewSlot({ ...ok, time: "9am" }, today).error);
  assert.ok(parseNewSlot({ ...ok, maxSlots: 0 }, today).error);
  assert.ok(parseNewSlot({ ...ok, maxSlots: 51 }, today).error);
  assert.ok(parseNewSlot({ ...ok, docTypeId: "" }, today).error);
});
