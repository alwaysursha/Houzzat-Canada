/**
 * Valuation uses sold prices only. Asking prices and unexplained
 * adjustments do not create a value.
 */

import assert from "node:assert/strict";
import {
  soldEvidencePrice,
  summarizeSoldEvidence,
  expansionExplanation,
  studioPasses,
} from "../../../src/lib/cma/valuation.ts";
import type { CmaSelectedComp } from "../../../src/lib/cma/schema.ts";

function sold(price: number | null, extra?: Partial<CmaSelectedComp>): CmaSelectedComp {
  return {
    mlsNumber: "S1",
    source: "AUTO",
    role: "SOLD",
    score: 80,
    reasons: [],
    negativeReasons: [],
    outlier: false,
    distanceKm: 0.4,
    property: {
      addressLine: "1 Sold St",
      unitNumber: null,
      city: "Toronto",
      community: null,
      postalCode: null,
      propertyType: "DETACHED",
      beds: 3,
      baths: 2,
      sqft: 1500,
      livingAreaRange: null,
      parkingSpaces: 1,
      yearBuilt: 1990,
      maintenanceFee: null,
      listPrice: 2_000_000,
      soldPrice: price,
      soldAt: "2026-11-01",
      listedAt: "2026-10-01",
      daysOnMarket: 20,
      status: "SOLD",
      lat: 43.7,
      lng: -79.4,
    },
    ...extra,
  };
}

function run() {
  console.log("\n=== CMA VALUATION ===\n");

  console.log("[1] Asking price is not sold evidence...");
  {
    const active = sold(null, { role: "ACTIVE", mlsNumber: "A1" });
    assert.equal(soldEvidencePrice(active), null);
    const summary = summarizeSoldEvidence([active]);
    assert.equal(summary.quality, "INSUFFICIENT");
    assert.equal(summary.indicatedLow, null);
    assert.equal(summary.median, null);
    console.log("  -> PASS");
  }

  console.log("[2] An adjustment without a reason is ignored...");
  {
    const price = soldEvidencePrice(
      sold(800_000, { adjustmentAmount: 50_000, adjustmentReason: "no" }),
    );
    assert.equal(price, 800_000);
    const adjusted = soldEvidencePrice(
      sold(800_000, {
        adjustmentAmount: 25_000,
        adjustmentReason: "Finished basement added after the sale.",
      }),
    );
    assert.equal(adjusted, 825_000);
    console.log("  -> PASS");
  }

  console.log("[3] Three sold prices produce a range and expansion is explained...");
  {
    const summary = summarizeSoldEvidence([
      sold(700_000, { mlsNumber: "S1" }),
      sold(800_000, { mlsNumber: "S2" }),
      sold(900_000, { mlsNumber: "S3" }),
    ]);
    assert.equal(summary.soldCount, 3);
    assert.equal(summary.median, 800_000);
    assert.ok(summary.indicatedLow != null && summary.indicatedLow < 800_000);
    assert.equal(summary.quality, "GOOD");
    const passes = studioPasses({ radiusKm: 1, soldAgeDays: 90, expand: true });
    assert.equal(passes[0]?.maxKm, 1);
    assert.match(expansionExplanation(passes[0]!), /No filters were relaxed/);
    assert.match(expansionExplanation(passes[1]!), /expanded/);
    console.log("  -> PASS");
  }

  console.log("\nCMA VALUATION — ALL TESTS PASSED\n");
}

run();
