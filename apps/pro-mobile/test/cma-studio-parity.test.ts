/**
 * Automatic CMA workflow parity: unknown specs stay unknown, agent-provided
 * comparables stay off the MLS inventory, and selection limits are explicit.
 */

import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { buildAgentComparable } from "../../../src/lib/cma/studio-manual-comp.ts";
import { buildStudioSubject } from "../../../src/lib/cma/studio-subject.ts";
import { resolveSelectionLimits } from "../../../src/lib/cma/valuation.ts";

const REPO = join(__dirname, "../../..");

function run() {
  console.log("\n=== CMA STUDIO PARITY ===\n");

  console.log("[1] Unknown subject fields stay unknown...");
  {
    const built = buildStudioSubject({
      origin: "MANUAL",
      addressLine: "18 Example Crescent",
      city: "Toronto",
      propertyType: "CONDO_APT",
      beds: null,
      baths: null,
      lat: 43.7,
      lng: -79.4,
    });
    assert.equal(built.ok, true);
    if (!built.ok) return;
    assert.equal(built.subject.propertyType, "CONDO_APT");
    assert.equal(built.subject.beds, null);
    assert.equal(built.subject.baths, null);
    assert.equal(built.subject.sqft, null);
    assert.equal(built.subject.yearBuilt, null);
    assert.equal(built.subject.features ?? null, null);
    assert.equal(built.subject.mlsNumber, null);
    console.log("  -> PASS");
  }

  console.log("[2] Agent-provided comparable is labeled and has no invented sale...");
  {
    const missing = buildAgentComparable({
      id: "agent-test0001",
      role: "SOLD",
      addressLine: "4 Private Lane",
      city: "Toronto",
      propertyType: "UNKNOWN",
      beds: null,
      baths: null,
      sqft: null,
      lat: null,
      lng: null,
      listPrice: null,
      soldPrice: null,
      soldAt: null,
      note: "Lawyer's closing statement",
    });
    assert.equal(missing.ok, false);
    const built = buildAgentComparable({
      id: "agent-test0001",
      role: "SOLD",
      addressLine: "4 Private Lane",
      city: "Toronto",
      propertyType: "UNKNOWN",
      beds: null,
      baths: null,
      sqft: null,
      lat: null,
      lng: null,
      listPrice: null,
      soldPrice: 900000,
      soldAt: null,
      note: "Lawyer's closing statement",
    });
    assert.equal(built.ok, true);
    if (!built.ok) return;
    assert.equal(built.comp.source, "AGENT");
    assert.equal(built.comp.property.soldPrice, 900000);
    assert.equal(built.comp.property.beds, null);
    assert.equal(built.comp.reasons[0]?.includes("Not an MLS record"), true);
    const source = readFileSync(join(REPO, "src/lib/cma/studio-manual-comp.ts"), "utf8");
    assert.equal(source.includes("prisma"), false);
    console.log("  -> PASS");
  }

  console.log("[3] Search limits follow the agent instead of a hidden default...");
  {
    assert.deepEqual(resolveSelectionLimits(undefined), { soldLimit: 10, competitionLimit: 6 });
    assert.deepEqual(
      resolveSelectionLimits({ radiusKm: 4, soldAgeDays: 180, expand: false, soldLimit: 4, competitionLimit: 0 }),
      { soldLimit: 4, competitionLimit: 0 },
    );
    console.log("  -> PASS");
  }

  console.log("[4] Mobile studio does not hardcode detached or a fixed search...");
  {
    const screen = readFileSync(
      join(REPO, "apps/pro-mobile/src/screens/CmaStudioScreen.tsx"),
      "utf8",
    );
    assert.equal(screen.includes('propertyType: "DETACHED"'), false);
    assert.equal(screen.includes("radiusKm: 1.5"), false);
    assert.equal(screen.includes("soldAgeDays: 90"), false);
    assert.equal(screen.includes("Generate CMA"), true);
    assert.equal(screen.includes("System-supported indicated range"), true);
    assert.equal(screen.includes("buildAgentComparable"), true);
    console.log("  -> PASS");
  }

  console.log("\nCMA studio parity: PASS\n");
}

run();
