import assert from "node:assert/strict";
import { formatCad, parseCadAmount } from "../src/lib/cma/money";

assert.deepEqual(parseCadAmount(""), { ok: true, amount: null });
assert.deepEqual(parseCadAmount("725000"), { ok: true, amount: 725000 });
assert.deepEqual(parseCadAmount("$725,000"), { ok: true, amount: 725000 });
assert.deepEqual(parseCadAmount("725,000.00"), { ok: true, amount: 725000 });
assert.equal(parseCadAmount("725,0000").ok, false);
assert.equal(parseCadAmount("725.000").ok, false);
assert.equal(parseCadAmount("12.50").ok, false);
assert.equal(parseCadAmount("abc").ok, false);
assert.equal(formatCad(Number.NaN), "—");
assert.equal(formatCad(Number.POSITIVE_INFINITY), "—");
assert.equal(formatCad(725000), "$725,000");

console.log("cma-money-selftest ok");
