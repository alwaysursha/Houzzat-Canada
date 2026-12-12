import assert from "node:assert/strict";
import {
  STATUS_TAGS,
  statusForTransaction,
  statusTagEnabled,
  statusTagSelected,
} from "../src/lib/listing-status-compat";

const sale = STATUS_TAGS.filter((tag) => tag.transactionType === "SALE");
const lease = STATUS_TAGS.filter((tag) => tag.transactionType === "LEASE");

for (const tag of sale) {
  assert.equal(statusTagEnabled("SALE", tag), true);
  assert.equal(statusTagEnabled("LEASE", tag), false);
}
for (const tag of lease) {
  assert.equal(statusTagEnabled("LEASE", tag), true);
  assert.equal(statusTagEnabled("SALE", tag), false);
}

assert.equal(statusForTransaction("LEASE", "SOLD"), "ACTIVE");
assert.equal(statusForTransaction("LEASE", "SOLD_CONDITIONAL"), "ACTIVE");
assert.equal(statusForTransaction("LEASE", "LEASED"), "LEASED");
assert.equal(statusForTransaction("SALE", "LEASED"), "ACTIVE");
assert.equal(statusForTransaction("SALE", "SOLD"), "SOLD");
assert.equal(statusForTransaction("SALE", "SOLD_CONDITIONAL"), "SOLD_CONDITIONAL");

const sold = STATUS_TAGS.find((tag) => tag.key === "sold");
assert.ok(sold);
assert.equal(statusTagSelected("SALE", "SOLD", sold), true);
assert.equal(statusTagSelected("LEASE", "SOLD", sold), false);

console.log("listing status compatibility ok");
