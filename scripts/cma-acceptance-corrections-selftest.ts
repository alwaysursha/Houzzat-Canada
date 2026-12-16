/**
 * Checks the acceptance corrections without a database or a renderer.
 */
import assert from "node:assert/strict";
import { boundaryNote } from "../src/lib/cma/geo-boundary";
import {
  rangeChartPlacement,
  recommendationRangeRelationship,
  specificationGap,
} from "../src/lib/cma/valuation";

const subjectGap = specificationGap({
  label: "living area",
  subjectKnown: false,
  comparableKnown: true,
});
assert.equal(subjectGap, "Subject living area was not recorded");
assert.equal(subjectGap?.includes("unknown"), false);

const comparableGap = specificationGap({
  label: "lot size",
  subjectKnown: true,
  comparableKnown: false,
});
assert.equal(comparableGap, "Comparable lot size was not recorded");

const stopped = boundaryNote({
  polygon: false,
  stage: 3,
  maxKm: 8,
  maxSoldAgeDays: 365,
  requested: 10,
  found: 2,
  firstPassFound: 2,
  propertyType: "TOWNHOUSE",
});
assert.match(stopped, /Requested 10/);
assert.match(stopped, /found 2/);
assert.match(stopped, /no further stage is permitted/);
assert.match(stopped, /TOWNHOUSE/);
assert.match(stopped, /not changed between stages/);

const reached = boundaryNote({
  polygon: false,
  stage: 2,
  maxKm: 3,
  maxSoldAgeDays: 180,
  requested: 10,
  found: 10,
  firstPassFound: 2,
  propertyType: "TOWNHOUSE",
});
assert.match(reached, /requested count was reached/);
assert.match(reached, /found 10/);

const polygon = boundaryNote({
  polygon: true,
  stage: 2,
  maxKm: 6,
  maxSoldAgeDays: 180,
});
assert.match(polygon, /same drawn boundary/);
assert.equal(polygon.includes("6 km"), false);

const off = boundaryNote({
  polygon: false,
  stage: 1,
  maxKm: 1.5,
  maxSoldAgeDays: 90,
  requested: 10,
  found: 2,
  propertyType: "TOWNHOUSE",
});
assert.match(off, /Expansion is off/);

const placement = rangeChartPlacement({
  indicatedLow: 652_800,
  indicatedHigh: 707_200,
  recommended: 725_000,
});
assert.ok(placement);
assert.ok(placement.marker != null && placement.marker < 95 && placement.marker > 5);
assert.ok(placement.indicatedRight < placement.marker);

const relationship = recommendationRangeRelationship(725_000, 652_800, 707_200);
assert.match(relationship ?? "", /\$725,000 is above the indicated range/);

console.log("cma-acceptance-corrections-selftest ok");
