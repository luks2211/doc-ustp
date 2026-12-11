import { test } from "node:test";
import assert from "node:assert/strict";
import { getPaidPaymentReference } from "../api/payment-review.js";

test("in-person payment approval records a reference when none was supplied", () => {
  assert.equal(getPaidPaymentReference("In Person", null), "In-person payment");
});

test("payment approval preserves a provided reference", () => {
  assert.equal(getPaidPaymentReference("GCash", "  GC-12345  "), "GC-12345");
});

test("payment approval rejects GCash payments without a reference", () => {
  assert.throws(
    () => getPaidPaymentReference("GCash", null),
    (error) => error.status === 409 && /reference is required/i.test(error.message),
  );
});
