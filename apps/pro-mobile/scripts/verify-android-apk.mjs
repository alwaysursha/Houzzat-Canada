/**
 * Extract the JavaScript bundle from an APK and verify package, version,
 * certificate, bytes, source fingerprint, and the production Firebase client.
 * A checksum of a file outside the APK is not a successful result.
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  ACCEPTED_DEV,
  ACCEPTED_PRODUCTION,
  UPLOAD_CERT_SHA256,
  assessAndroidApk,
  generatedBundlePaths,
  readApkFacts,
  readFlavorVersion,
  readGitHead,
  releaseManifestDocument,
  sourceFingerprint,
} from "./android-bundle-lib.mjs";

const mobileRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

function arg(name) {
  const index = process.argv.indexOf(name);
  if (index < 0) return null;
  return process.argv[index + 1] ?? null;
}

function fail(failures) {
  for (const failure of failures) console.error(`FAIL ${failure}`);
  process.exit(1);
}

const apkPath = arg("--apk");
const expectName = arg("--expect");
const manifestOut = arg("--manifest-out");
if (!apkPath || !expectName) {
  console.error("Usage: node scripts/verify-android-apk.mjs --apk <file> --expect <accepted-production|accepted-dev|generated> [--manifest-out <file>]");
  process.exit(2);
}

const repoRoot = path.resolve(mobileRoot, "..", "..");
const fingerprint = sourceFingerprint(mobileRoot);
let expected;
if (expectName === "accepted-production") expected = ACCEPTED_PRODUCTION;
else if (expectName === "accepted-dev") expected = ACCEPTED_DEV;
else if (expectName === "generated") {
  const flavor = arg("--flavor") ?? "production";
  if (flavor !== "production" && flavor !== "dev") fail([`unknown flavor ${flavor}`]);
  const gradleText = fs.readFileSync(path.join(mobileRoot, "android", "app", "build.gradle"), "utf8");
  const version = readFlavorVersion(gradleText, flavor);
  const manifestPath = generatedBundlePaths(mobileRoot).manifest;
  if (!fs.existsSync(manifestPath)) fail(["generated bundle manifest is missing"]);
  const buildInput = JSON.parse(fs.readFileSync(manifestPath, "utf8"));
  if (buildInput.sourceFingerprint !== fingerprint) {
    fail(["build-input manifest does not match the current source fingerprint"]);
  }
  expected = {
    flavor,
    packageName: flavor === "dev" ? "com.houzzat.pro.dev" : "com.houzzat.pro",
    versionName: version.versionName,
    versionCode: version.versionCode,
    certificateSha256: UPLOAD_CERT_SHA256,
    bundleSha256: buildInput.bundleSha256,
    firebaseProjectId: flavor === "production" ? "houzzat-aa1b0" : null,
    sourceCommit: readGitHead(repoRoot),
    requireSourceFingerprint: true,
  };
} else {
  fail([`unknown expectation ${expectName}`]);
}

const googleServices = JSON.parse(
  fs.readFileSync(path.join(mobileRoot, "android", "app", "google-services.json"), "utf8"),
);
const facts = readApkFacts(path.resolve(apkPath), mobileRoot, googleServices);
facts.currentSourceFingerprint = fingerprint;
if (expectName === "generated") {
  const manifestPath = generatedBundlePaths(mobileRoot).manifest;
  const buildInput = JSON.parse(fs.readFileSync(manifestPath, "utf8"));
  facts.buildInputBundleSha256 = buildInput.bundleSha256;
}
const result = assessAndroidApk(facts, expected);
if (!result.ok) fail(result.failures);

const document = releaseManifestDocument(facts, expected);
if (manifestOut) {
  fs.mkdirSync(path.dirname(path.resolve(manifestOut)), { recursive: true });
  fs.writeFileSync(path.resolve(manifestOut), `${JSON.stringify(document, null, 2)}\n`);
}
console.log(JSON.stringify(document, null, 2));
console.log("android-apk-verified");
