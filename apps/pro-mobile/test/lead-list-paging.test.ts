import assert from "node:assert/strict";
import {
  groupLeadsByStatus,
  leadListPrintText,
  mergeLeadPages,
} from "../src/lib/lead-list-paging";

const merged = mergeLeadPages(
  [{ id: "a" }, { id: "b" }],
  [{ id: "b" }, { id: "c" }],
);
assert.deepEqual(merged.map((row) => row.id), ["a", "b", "c"]);

const board = groupLeadsByStatus([
  { status: "NEW_LEAD" },
  { status: "CONTACTED" },
  { status: "NEW_LEAD" },
]);
assert.equal(board.find((column) => column.status === "NEW_LEAD")?.leads.length, 2);
assert.equal(board.find((column) => column.status === "SOLD")?.leads.length, undefined);

const printed = leadListPrintText([
  { customer: { name: "Ada", phone: "555" }, status: "NEW_LEAD" },
]);
assert.match(printed, /1\. Ada/);
assert.match(printed, /NEW LEAD/);

console.log("lead-list-paging-ok");
