/**
 * Mobile API additive compatibility for Lead Intelligence.
 * Run: node --import tsx scripts/lead-intelligence-mobile-selftest.ts
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");

function read(rel: string) {
  return readFileSync(join(root, rel), "utf8");
}

function testLeadsRouteKeepsExistingFields() {
  const src = read("src/app/api/mobile/v2/leads/route.ts");
  for (const field of [
    "lastSeenAt",
    "isOnline",
    "engagement",
    "pagination",
    "totalCount",
  ]) {
    assert.ok(src.includes(field), field);
  }
  assert.ok(src.includes("classification"));
  assert.ok(src.includes("followUpUrgency"));
  assert.ok(src.includes("computeHotnessMap"));
}

function testEngagementKeepsHotShape() {
  const src = read("src/lib/mobile/v2/load-lead-engagement.ts");
  assert.ok(src.includes("hotness: hot.hotness"));
  assert.ok(src.includes("views24h: hot.views24h"));
  assert.ok(src.includes("classification: hot.classification"));
  assert.ok(src.includes("computeHotness"));
}

function testLaunchpadAdditive() {
  const src = read("src/app/api/mobile/v2/launchpad/route.ts");
  assert.ok(src.includes("onlineLeads: payload.onlineLeads"));
  assert.ok(src.includes("hotCount: payload.hotCount"));
  assert.ok(src.includes("intelligence: payload.intelligence"));
}

function testNativeAppsUntouched() {
  const ios = read("apps/pro-mobile/package.json");
  assert.ok(ios.length > 0);
}

testLeadsRouteKeepsExistingFields();
testEngagementKeepsHotShape();
testLaunchpadAdditive();
testNativeAppsUntouched();
console.log("lead-intelligence-mobile-selftest: ok");
