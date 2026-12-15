/**
 * Bundle freshness and APK extraction checks.
 * Run from apps/pro-mobile:
 *   node test/android-bundle-integrity.test.mjs
 */
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  ACCEPTED_BUNDLE_SHA256,
  ACCEPTED_DEV,
  ACCEPTED_PRODUCTION,
  REQUIRED_BUNDLE_MARKERS,
  STALE_203_BUNDLE_SHA256,
  assessAndroidApk,
  assessBundleText,
  buildManifest,
  fingerprintFromDigests,
  packagingAllowed,
  sha256,
  sourceFingerprint,
  verifyBundleState,
} from "../scripts/android-bundle-lib.mjs";

const mobileRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const gradle = fs.readFileSync(path.join(mobileRoot, "android/app/build.gradle"), "utf8");

function freshBundleText() {
  return `${REQUIRED_BUNDLE_MARKERS.join("\n")}\narrayBufferToBase64=function(n){for(var a=0;a<n.length;a+=3){}}\n`;
}

function gradleWithVersions(productionCode, devCode) {
  return `
    production { versionCode ${productionCode} versionName "2.0.5" }
    dev { versionCode ${devCode} versionName "3.0.0-dev" }
  `;
}

const fingerprint = fingerprintFromDigests([{ rel: "apps/pro-mobile/index.js", sha256: sha256("current") }]);
const changed = fingerprintFromDigests([{ rel: "apps/pro-mobile/index.js", sha256: sha256("edited") }]);
assert.notEqual(fingerprint, changed);

const bundleBuffer = Buffer.from(freshBundleText());
const manifest = buildManifest({ bundleBuffer, fingerprint, gitCommit: "abc" });
const fresh = verifyBundleState({
  bundleBuffer,
  manifest,
  sourceFingerprint: fingerprint,
  gradleText: gradleWithVersions(20024, 30054),
});
assert.deepEqual(fresh.failures, [], fresh.failures.join("\n"));
assert.equal(fresh.ok, true);

const missing = verifyBundleState({
  bundleBuffer: null,
  manifest,
  sourceFingerprint: fingerprint,
  gradleText: gradleWithVersions(20024, 30054),
});
assert.equal(missing.ok, false);
assert.equal(missing.failures.includes("JavaScript bundle is missing"), true);

const staleSource = verifyBundleState({
  bundleBuffer,
  manifest,
  sourceFingerprint: changed,
  gradleText: gradleWithVersions(20024, 30054),
});
assert.equal(staleSource.ok, false);
assert.equal(
  staleSource.failures.some((failure) => failure.includes("source fingerprint")),
  true,
);

const wrongBytes = verifyBundleState({
  bundleBuffer: Buffer.from(`${freshBundleText()}\nchanged`),
  manifest,
  sourceFingerprint: fingerprint,
  gradleText: gradleWithVersions(20024, 30054),
});
assert.equal(wrongBytes.ok, false);
assert.equal(
  wrongBytes.failures.some((failure) => failure.includes("do not match the build manifest")),
  true,
);

const oldEncoder = Buffer.from(
  `${freshBundleText()}\ni+=32768)o+=String.fromCharCode.apply(String,bytes)`,
);
assert.equal(
  assessBundleText(oldEncoder.toString("utf8")).some((failure) => failure.includes("fromCharCode")),
  true,
);

const locksPreviousCandidate = packagingAllowed(
  gradleWithVersions(20023, 30053),
  sha256("not-the-accepted-bundle"),
  "production",
);
assert.equal(locksPreviousCandidate.ok, false);
const currentRelease = packagingAllowed(gradle, sha256("new-release"), "production");
assert.equal(currentRelease.ok, true, currentRelease.failures.join("\n"));
assert.equal(currentRelease.production.versionCode, "20026");
const devBundle = packagingAllowed(gradle, sha256("new-dev-bundle"), "dev");
assert.equal(devBundle.ok, true, devBundle.failures.join("\n"));
const productionStillLocked = packagingAllowed(
  gradleWithVersions(20023, 30053),
  sha256("new-dev-bundle"),
  "production",
);
assert.equal(productionStillLocked.ok, false);
const bumped = packagingAllowed(gradleWithVersions(20024, 30054), sha256("new-release"));
assert.equal(bumped.ok, true, bumped.failures.join("\n"));
const rejectedCode = packagingAllowed(gradleWithVersions(20022, 30052), ACCEPTED_BUNDLE_SHA256);
assert.equal(rejectedCode.ok, false);

const staleFacts = {
  packageName: "com.houzzat.pro",
  versionName: "2.0.5",
  versionCode: "20023",
  certificateSha256: ACCEPTED_PRODUCTION.certificateSha256,
  embeddedBundleSha256: STALE_203_BUNDLE_SHA256,
  bundleText: "i+=32768)o+=String.fromCharCode.apply",
  firebaseProjectIdPresent: true,
  firebaseClientPresent: true,
};
const staleApk = assessAndroidApk(staleFacts, ACCEPTED_PRODUCTION);
assert.equal(staleApk.ok, false);
assert.equal(
  staleApk.failures.some((failure) => failure.includes("rejected Production 2.0.3")),
  true,
);

const wrongPackage = assessAndroidApk(
  {
    ...staleFacts,
    packageName: "com.houzzat.app",
    versionCode: "20022",
    versionName: "2.0.5",
    embeddedBundleSha256: ACCEPTED_BUNDLE_SHA256,
    bundleText: freshBundleText(),
  },
  ACCEPTED_PRODUCTION,
);
assert.equal(wrongPackage.ok, false);
assert.equal(wrongPackage.failures.some((failure) => failure.includes("package")), true);
assert.equal(wrongPackage.failures.some((failure) => failure.includes("versionCode")), true);

const checkoutFingerprint = sourceFingerprint(mobileRoot);
assert.match(checkoutFingerprint, /^[0-9a-f]{64}$/);
assert.equal(sourceFingerprint(mobileRoot), checkoutFingerprint);

function verifyApk(apkPath, expectName, manifestOut) {
  const args = [
    path.join(mobileRoot, "scripts/verify-android-apk.mjs"),
    "--apk",
    apkPath,
    "--expect",
    expectName,
  ];
  if (manifestOut) args.push("--manifest-out", manifestOut);
  const result = execFileSync(process.execPath, args, {
    cwd: mobileRoot,
    encoding: "utf8",
    stdio: ["ignore", "pipe", "pipe"],
  });
  return result;
}

const productionApk = "/Users/ali/Desktop/HouzzatPRO-Production-2.0.5-20023.apk";
const rejectedApk = "/Users/ali/Desktop/HouzzatPRO-Production-2.0.5-20022.apk";
const devApk = "/Users/ali/Desktop/HouzzatPRO-Dev-UI-049.apk";
if (!fs.existsSync(productionApk) || !fs.existsSync(rejectedApk)) {
  throw new Error("Accepted and rejected production APKs must both be on the Desktop for this check");
}

let rejectedError = "";
try {
  verifyApk(rejectedApk, "accepted-production");
} catch (error) {
  rejectedError = `${error.stderr || ""}\n${error.stdout || ""}`;
}
assert.equal(rejectedError.includes("android-apk-verified"), false);
assert.match(rejectedError, /FAIL/);
assert.match(rejectedError, /2\.0\.3|embedded bundle/);

const manifestDir = fs.mkdtempSync(path.join(os.tmpdir(), "houzzat-release-manifest-"));
const productionManifest = path.join(manifestDir, "production.json");
const productionOut = verifyApk(productionApk, "accepted-production", productionManifest);
assert.match(productionOut, /android-apk-verified/);
const productionDocument = JSON.parse(fs.readFileSync(productionManifest, "utf8"));
assert.equal(productionDocument.verdict, "pass");
assert.equal(productionDocument.embeddedBundleSha256, ACCEPTED_BUNDLE_SHA256);
assert.equal(productionDocument.packageName, ACCEPTED_PRODUCTION.packageName);
assert.equal(productionDocument.versionCode, 20023);
assert.equal(productionDocument.certificateSha256, ACCEPTED_PRODUCTION.certificateSha256);
assert.equal(JSON.stringify(productionDocument).includes("storePassword"), false);
assert.equal(JSON.stringify(productionDocument).includes("keyPassword"), false);

if (fs.existsSync(devApk)) {
  const devManifest = path.join(manifestDir, "dev.json");
  const devOut = verifyApk(devApk, "accepted-dev", devManifest);
  assert.match(devOut, /android-apk-verified/);
  const devDocument = JSON.parse(fs.readFileSync(devManifest, "utf8"));
  assert.equal(devDocument.packageName, ACCEPTED_DEV.packageName);
  assert.equal(devDocument.versionCode, 30053);
  assert.equal(devDocument.embeddedBundleSha256, ACCEPTED_BUNDLE_SHA256);
}

console.log("android-bundle-integrity-ok");
