import { test } from "node:test";
import assert from "node:assert/strict";
import { refundAmount, refundReference } from "../api/refunds.js";

test("refund amount is copies x processing fee", () => {
  assert.equal(refundAmount(2, "50.00"), 100);
  assert.equal(refundAmount(3, 33.33), 99.99);
});

test("GCash refunds need a reference number", () => {
  assert.throws(() => refundReference("GCash", ""), (e) => e.status === 400 && /GCash refund reference/.test(e.message));
  assert.equal(refundReference("GCash", " GC-1 "), "GC-1");
});

test("in-person refunds default to a cash refund at the registrar", () => {
  assert.equal(refundReference("In Person", ""), "Cash refund at registrar");
  assert.equal(refundReference(null, "OR-9"), "OR-9");
});
