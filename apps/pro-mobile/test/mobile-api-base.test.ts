/**
 * Production stays on the live API. A development build uses staging only when
 * the approved origin is selected, and fails closed otherwise. No network.
 *
 * Run from apps/pro-mobile:
 *   pnpm exec tsx --tsconfig tsconfig.runtime.json test/mobile-api-base.test.ts
 */

import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  APPROVED_STAGING_WEB_ORIGINS,
  BLOCKED_STAGING_WEB_ORIGINS,
  PRODUCTION_MOBILE_API_BASE,
  PRODUCTION_WEB_ORIGIN,
  isApprovedStagingPage,
  isBlockedStagingPage,
  resolveMobileApiBase,
} from "../src/lib/mobile-api-base";
import { activeSecureStorageKeys, SECURE_STORAGE_KEYS } from "../src/storage/secure-storage";
import { applyNativeVariant, isDevFlavor, isStagingMode } from "../src/lib/variant-flags";

const approvedStagingOrigin = APPROVED_STAGING_WEB_ORIGINS[0];
const retiredLocalStagingOrigin = "http://127.0.0.1:3020";

function assertProduction(decision: ReturnType<typeof resolveMobileApiBase>): void {
  assert.equal(decision.ok, true);
  if (decision.ok) {
    assert.equal(decision.base, PRODUCTION_MOBILE_API_BASE);
    assert.equal(decision.webOrigin, PRODUCTION_WEB_ORIGIN);
  }
}

assertProduction(resolveMobileApiBase({ devFlavor: false, configuredOrigin: "" }));
assertProduction(resolveMobileApiBase({ devFlavor: true, configuredOrigin: "" }));
assert.equal(
  resolveMobileApiBase({ devFlavor: false, configuredOrigin: retiredLocalStagingOrigin }).ok,
  false,
);
assert.equal(
  resolveMobileApiBase({ devFlavor: true, configuredOrigin: retiredLocalStagingOrigin }).ok,
  false,
);
assert.equal(
  resolveMobileApiBase({ devFlavor: true, configuredOrigin: PRODUCTION_WEB_ORIGIN }).ok,
  false,
);
assert.equal(
  resolveMobileApiBase({ devFlavor: false, configuredOrigin: approvedStagingOrigin }).ok,
  false,
);
const staging = resolveMobileApiBase({
  devFlavor: true,
  configuredOrigin: approvedStagingOrigin,
});
assert.equal(staging.ok, true);
if (staging.ok) {
  assert.equal(staging.webOrigin, approvedStagingOrigin);
  assert.equal(staging.base, `${approvedStagingOrigin}/api/mobile/v2`);
}
for (const blocked of BLOCKED_STAGING_WEB_ORIGINS) {
  assert.equal(resolveMobileApiBase({ devFlavor: true, configuredOrigin: blocked }).ok, false);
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
assert.equal(isStagingMode(), false);
assert.equal(activeSecureStorageKeys().AUTH_TOKENS, SECURE_STORAGE_KEYS.AUTH_TOKENS);

applyNativeVariant({
  devFlavor: true,
  perfLogs: false,
  appName: "HouzzatPRO Staging",
  stagingWebOrigin: approvedStagingOrigin,
});
assert.equal(isStagingMode(), true);
assert.equal(activeSecureStorageKeys().AUTH_TOKENS, "houzzat_pro_v2_staging_tokens");
assert.notEqual(activeSecureStorageKeys().AUTH_TOKENS, SECURE_STORAGE_KEYS.AUTH_TOKENS);
applyNativeVariant({ devFlavor: false, perfLogs: false, appName: "HouzzatPRO", stagingWebOrigin: "" });
assert.equal(isStagingMode(), false);
assert.equal(activeSecureStorageKeys().AUTH_TOKENS, SECURE_STORAGE_KEYS.AUTH_TOKENS);

const gradle = readFileSync("android/app/build.gradle", "utf8");
const productionFlavor = gradle.slice(gradle.indexOf("production {"), gradle.indexOf("dev {"));
const devFlavor = gradle.slice(gradle.indexOf("dev {"));
assert.equal(gradle.includes("127.0.0.1:3020"), false);
assert.equal(productionFlavor.includes("high-octane"), false);
assert.equal(devFlavor.includes("high-octane-staging"), false);
const beforeFlavors = gradle.slice(0, gradle.indexOf("productFlavors"));
assert.equal(beforeFlavors.includes('STAGING_WEB_ORIGIN", "\\"\\"'), true);
assert.equal(productionFlavor.includes("houzzat-vercel-test"), false);
assert.equal(devFlavor.includes(approvedStagingOrigin), true);
assert.equal(devFlavor.includes('STAGING_WEB_ORIGIN", "\\"\\"'), false);
assert.equal(gradle.includes("versionCode 30055"), true);

console.log("mobile-api-base-ok");
