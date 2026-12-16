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
  specificationGap,
  rangeChartPlacement,
  recommendationRangeRelationship,
} from "../../../src/lib/cma/valuation.ts";
import { boundaryNote } from "../../../src/lib/cma/geo-boundary.ts";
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

  console.log("[4] Actual sold prices stay separate from adjustments...");
  {
    const first = sold(1_050_000, {
      mlsNumber: "SYN-DET-SOLD-NEAR",
      score: 80,
      adjustmentAmount: 15_000,
      adjustmentReason: "Larger lot",
    });
    const second = sold(960_000, {
      mlsNumber: "SYN-DET-SOLD-MID",
      score: 80,
      adjustmentAmount: -10_000,
      adjustmentReason: "Smaller living area",
    });
    const summary = summarizeSoldEvidence([first, second]);
    assert.equal(summary.median, 1_005_000);
    assert.equal(summary.low, 960_000);
    assert.equal(summary.high, 1_050_000);
    assert.equal(summary.adjustedMedian, 1_007_500);
    assert.equal(summary.adjustedLow, 950_000);
    assert.equal(summary.adjustedHigh, 1_065_000);
    assert.equal(summary.indicatedMid, 1_007_500);
    assert.equal(summary.indicatedLow, 967_200);
    assert.equal(summary.indicatedHigh, 1_047_800);
    assert.equal(summary.quality, "LIMITED");
    const uneven = summarizeSoldEvidence([
      sold(1_050_000, {
        mlsNumber: "A",
        score: 90,
        adjustmentAmount: 15_000,
        adjustmentReason: "Larger lot",
      }),
      sold(960_000, {
        mlsNumber: "B",
        score: 40,
        adjustmentAmount: -10_000,
        adjustmentReason: "Smaller living area",
      }),
    ]);
    assert.equal(uneven.median, 1_005_000);
    assert.equal(uneven.adjustedMedian, 1_007_500);
    assert.notEqual(uneven.indicatedMid, uneven.adjustedMedian);
    assert.equal(summarizeSoldEvidence([sold(0), sold(null)]).indicatedLow, null);
    console.log("  -> PASS");
  }

  console.log("[5] Missing subject facts are not described as missing comparable facts...");
  {
    assert.equal(
      specificationGap({
        label: "living area",
        subjectKnown: false,
        comparableKnown: true,
      }),
      "Subject living area was not recorded",
    );
    assert.equal(
      specificationGap({
        label: "living area",
        subjectKnown: true,
        comparableKnown: false,
      }),
      "Comparable living area was not recorded",
    );
    assert.equal(
      specificationGap({
        label: "bed count",
        subjectKnown: true,
        comparableKnown: true,
      }),
      null,
    );
    console.log("  -> PASS");
  }

  console.log("[6] The range scale extends past a recommendation outside the indicated range...");
  {
    const placed = rangeChartPlacement({
      indicatedLow: 652_800,
      indicatedHigh: 707_200,
      recommended: 725_000,
    });
    assert.ok(placed);
    assert.ok(placed.marker != null && placed.marker < 100 && placed.marker > placed.indicatedRight);
    assert.match(
      recommendationRangeRelationship(725_000, 652_800, 707_200) ?? "",
      /above the indicated range/,
    );
    assert.equal(summarizeSoldEvidence([
      sold(680_000, { mlsNumber: "A" }),
      sold(680_000, { mlsNumber: "B" }),
    ]).indicatedLow, 652_800);
    const exhausted = boundaryNote({
      polygon: false,
      stage: 3,
      maxKm: 6,
      maxSoldAgeDays: 365,
      requested: 10,
      found: 2,
      firstPassFound: 2,
      propertyType: "TOWNHOUSE",
    });
    assert.match(exhausted, /no further stage is permitted/);
    assert.match(exhausted, /TOWNHOUSE/);
    assert.match(exhausted, /found 2/);
    const polygon = boundaryNote({
      polygon: true,
      stage: 2,
      maxKm: 6,
      maxSoldAgeDays: 180,
    });
    assert.match(polygon, /same drawn boundary/);
    assert.equal(polygon.includes("6 km"), false);
    console.log("  -> PASS");
  }

  console.log("\nCMA VALUATION — ALL TESTS PASSED\n");
}

run();
