import { test } from "node:test";
import assert from "node:assert/strict";
import { isMissed, manilaToday } from "../api/_dates.js";

test("manilaToday follows the Asia/Manila calendar day", () => {
  assert.equal(manilaToday(new Date("2026-12-18T17:00:00Z")), "2026-12-19");
  assert.equal(manilaToday(new Date("2026-12-18T15:59:00Z")), "2026-12-18");
});

test("a Reserved reservation is missed only after its claim date is over", () => {
  assert.equal(isMissed("Reserved", "2026-12-07", "2026-12-08"), true);
  assert.equal(isMissed("Reserved", "2026-12-08", "2026-12-08"), false);
  assert.equal(isMissed("Reserved", "2026-12-09", "2026-12-08"), false);
});

test("claimed, cancelled and archived reservations are never flagged as missed", () => {
  for (const status of ["Claimed", "Cancelled", "Archived"]) {
    assert.equal(isMissed(status, "2026-12-01", "2026-12-08"), false);
  }
});
