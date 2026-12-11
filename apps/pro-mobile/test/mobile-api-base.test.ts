/**
 * Dev and production both use the live API. No network.
 *
 * Run from apps/pro-mobile:
 *   pnpm exec tsx --tsconfig tsconfig.runtime.json test/mobile-api-base.test.ts
 */

import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  BLOCKED_STAGING_WEB_ORIGINS,
  PRODUCTION_MOBILE_API_BASE,
  PRODUCTION_WEB_ORIGIN,
  isApprovedStagingPage,
  isBlockedStagingPage,
  resolveMobileApiBase,
} from "../src/lib/mobile-api-base";
import { applyNativeVariant, isDevFlavor } from "../src/lib/variant-flags";

const retiredLocalStagingOrigin = "http://127.0.0.1:3020";
const origins = [
  "",
  retiredLocalStagingOrigin,
  "https://app.houzzatpro.com",
  "https://houzzatpro.com",
  "https://example.com",
  ...BLOCKED_STAGING_WEB_ORIGINS,
];

for (const configuredOrigin of origins) {
  for (const devFlavor of [false, true]) {
    const decision = resolveMobileApiBase({ devFlavor, configuredOrigin });
    assert.equal(decision.ok, true);
    if (decision.ok) {
      assert.equal(decision.base, PRODUCTION_MOBILE_API_BASE);
      assert.equal(decision.webOrigin, PRODUCTION_WEB_ORIGIN);
    }
  }
}

for (const blocked of BLOCKED_STAGING_WEB_ORIGINS) {
  assert.equal(isBlockedStagingPage(`${blocked}/agent/leads`), true);
  assert.equal(isApprovedStagingPage(`${blocked}/agent/leads`), false);
}

assert.equal(isApprovedStagingPage(`${retiredLocalStagingOrigin}/pro/sign-in`), false);
assert.equal(isApprovedStagingPage("http://127.0.0.1:3010/pro/sign-in"), false);
assert.equal(isApprovedStagingPage("https://app.houzzatpro.com/pro/sign-in"), false);
assert.equal(isBlockedStagingPage("https://user:secret@app.houzzatpro.com/agent/profile"), false);
assert.equal(isBlockedStagingPage("https://houzzat.houzzatpro.com/agent/profile"), false);
const apiBaseSource = readFileSync("src/lib/mobile-api-base.ts", "utf8");
assert.equal(apiBaseSource.includes(".username"), false);
assert.equal(apiBaseSource.includes(".password"), false);

applyNativeVariant({ devFlavor: false, perfLogs: false, appName: "HouzzatPRO" });
assert.equal(isDevFlavor(), false);

const gradle = readFileSync("android/app/build.gradle", "utf8");
const productionFlavor = gradle.slice(gradle.indexOf("production {"), gradle.indexOf("dev {"));
const devFlavor = gradle.slice(gradle.indexOf("dev {"));
assert.equal(gradle.includes("127.0.0.1:3020"), false);
assert.equal(productionFlavor.includes("high-octane"), false);
assert.equal(devFlavor.includes("high-octane-staging"), false);
assert.equal(devFlavor.includes('STAGING_WEB_ORIGIN", "\\"\\"'), true);
assert.equal(gradle.includes("STAGING_WEB_ORIGIN"), true);

console.log("mobile-api-base-ok");
