/**
 * Manual and historical CMA subjects stay private to the report.
 */

import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { buildStudioSubject } from "../../../src/lib/cma/studio-subject.ts";

const REPO = join(__dirname, "../../..");

function run() {
  console.log("\n=== CMA STUDIO SUBJECT ===\n");

  console.log("[1] Manual subject has no MLS number and keeps unknown beds...");
  {
    const built = buildStudioSubject({
      origin: "MANUAL",
      addressLine: "18 Example Crescent",
      city: "Toronto",
      province: "ON",
      propertyType: "DETACHED",
      beds: null,
      baths: 2,
      lat: 43.7,
      lng: -79.4,
    });
    assert.equal(built.ok, true);
    if (!built.ok) return;
    assert.equal(built.subject.mlsNumber, null);
    assert.equal(built.subject.origin, "MANUAL");
    assert.equal(built.subject.beds, null);
    assert.equal(built.subject.baths, 2);
    console.log("  -> PASS");
  }

  console.log("[2] Manual entry cannot invent an MLS number...");
  {
    const built = buildStudioSubject({
      origin: "MANUAL",
      mlsNumber: "C0000000",
      addressLine: "18 Example Crescent",
      city: "Toronto",
      propertyType: "DETACHED",
      beds: 3,
      baths: 2,
      lat: 43.7,
      lng: -79.4,
    });
    assert.equal(built.ok, false);
    console.log("  -> PASS");
  }

  console.log("[3] Draft persistence does not write listing inventory...");
  {
    const source = readFileSync(
      join(REPO, "src/lib/cma/studio-draft.ts"),
      "utf8",
    );
    assert.equal(source.includes("listing.create"), false);
    assert.equal(source.includes("listing.update"), false);
    assert.ok(source.includes("cmaReport.create"));
    console.log("  -> PASS");
  }

  console.log("\nCMA STUDIO SUBJECT — ALL TESTS PASSED\n");
}

run();
