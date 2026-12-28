import test from "node:test";
import assert from "node:assert/strict";
import { parseReportRange, showRate } from "../api/_report.js";

test("defaults to the last 30 days", () => {
  assert.deepEqual(parseReportRange({}, "2026-12-29"), { from: "2026-11-30", to: "2026-12-29" });
});
test("accepts a valid range and rejects bad ones", () => {
  assert.deepEqual(parseReportRange({ from: "2026-01-01", to: "2026-01-31" }, "2026-12-29"), { from: "2026-01-01", to: "2026-01-31" });
  assert.ok(parseReportRange({ from: "2026-02-01", to: "2026-01-01" }).error);
  assert.ok(parseReportRange({ from: "2020-01-01", to: "2026-01-01" }).error);
  assert.deepEqual(parseReportRange({ from: "bad", to: "x" }, "2026-12-29"), { from: "2026-11-30", to: "2026-12-29" });
});
test("show rate", () => {
  assert.equal(showRate(3, 1), 75);
  assert.equal(showRate(0, 0), null);
});
