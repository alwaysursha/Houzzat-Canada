import assert from "node:assert/strict";
import { presentTransactionPrice } from "../src/lib/transaction-price";

const active = presentTransactionPrice({
  status: "ACTIVE",
  transactionType: "SALE",
  listPrice: 899900,
  soldPrice: null,
});
assert.equal(active.primaryAmount, "$899,900");
assert.equal(active.primaryLabel, null);
assert.equal(active.unavailable, null);
assert.equal(active.comparison, null);

const below = presentTransactionPrice({
  status: "SOLD",
  transactionType: "SALE",
  listPrice: 899900,
  soldPrice: 875000,
  soldAt: "2026-03-02T00:00:00.000Z",
});
assert.equal(below.primaryLabel, "Sold Price");
assert.equal(below.primaryAmount, "$875,000");
assert.equal(below.secondaryLabel, "Asking Price");
assert.equal(below.secondaryAmount, "$899,900");
assert.equal(below.comparison, "$24,900 below asking");
assert.equal(below.percentOfAsking, "97.2% of asking price");
assert.match(below.closedOn ?? "", /^Sold /);

const above = presentTransactionPrice({
  status: "SOLD",
  transactionType: "SALE",
  listPrice: 800000,
  soldPrice: 820000,
});
assert.equal(above.comparison, "$20,000 above asking");
assert.equal(above.percentOfAsking, "102.5% of asking price");

const atAsking = presentTransactionPrice({
  status: "SOLD",
  transactionType: "SALE",
  listPrice: 500000,
  soldPrice: 500000,
});
assert.equal(atAsking.comparison, "At asking");
assert.equal(atAsking.percentOfAsking, "100.0% of asking price");

const missing = presentTransactionPrice({
  status: "SOLD",
  transactionType: "SALE",
  listPrice: 640000,
  soldPrice: null,
});
assert.equal(missing.primaryLabel, "Asking Price");
assert.equal(missing.primaryAmount, "$640,000");
assert.equal(missing.unavailable, "Sold price unavailable");
assert.equal(missing.comparison, null);
assert.equal(missing.percentOfAsking, null);

const zeroSold = presentTransactionPrice({
  status: "SOLD",
  transactionType: "SALE",
  listPrice: 640000,
  soldPrice: 0,
});
assert.equal(zeroSold.unavailable, "Sold price unavailable");
assert.equal(zeroSold.primaryAmount, "$640,000");

const leased = presentTransactionPrice({
  status: "LEASED",
  transactionType: "LEASE",
  listPrice: 3200,
  soldPrice: 3000,
});
assert.equal(leased.primaryLabel, "Leased Price");
assert.equal(leased.primaryAmount, "$3,000/mo");
assert.equal(leased.secondaryAmount, "$3,200/mo");
assert.equal(leased.comparison, "$200/mo below asking");

const terminated = presentTransactionPrice({
  status: "TERMINATED",
  transactionType: "SALE",
  listPrice: 750000,
  soldPrice: 700000,
});
assert.equal(terminated.primaryLabel, "Asking Price");
assert.equal(terminated.primaryAmount, "$750,000");
assert.equal(terminated.comparison, null);
assert.equal(terminated.unavailable, null);

const expired = presentTransactionPrice({
  status: "EXPIRED",
  transactionType: "SALE",
  listPrice: 410000,
  soldPrice: null,
});
assert.equal(expired.primaryLabel, "Asking Price");
assert.equal(expired.primaryAmount, "$410,000");
assert.equal(expired.unavailable, null);

const incomplete = presentTransactionPrice({
  status: "SOLD",
  transactionType: "SALE",
  listPrice: 0,
  soldPrice: 875000,
});
assert.equal(incomplete.primaryAmount, "$875,000");
assert.equal(incomplete.percentOfAsking, null);
assert.equal(incomplete.comparison, null);

console.log("transaction-price-ok");
