/**
 * Lightweight contract checks for Puro auth probe behaviour (mocked).
 * Run: node Backend/tests/puroAuthContract.test.js
 */

import assert from "assert";

function classifyRedeemStatus(status) {
  if (status === 400) return { valid: true, reason: "empty body with valid pcs_" };
  if (status === 401) return { valid: false, reason: "invalid pcs_" };
  if (status === 200) return { valid: true, reason: "unexpected success" };
  return { valid: false, reason: `unexpected ${status}` };
}

assert.strictEqual(classifyRedeemStatus(400).valid, true);
assert.strictEqual(classifyRedeemStatus(401).valid, false);

function normalizeFacilities(raw) {
  if (Array.isArray(raw)) return raw;
  if (Array.isArray(raw?.items)) return raw.items;
  if (Array.isArray(raw?.data)) return raw.data;
  if (Array.isArray(raw?.facilities)) return raw.facilities;
  return [];
}

const sample = normalizeFacilities({
  items: [{ id: "fac_1", label: "Pilot" }],
});
assert.strictEqual(sample.length, 1);
assert.strictEqual(sample[0].id, "fac_1");

console.log("puroAuthContract: ok");
