/**
 * Generate the Android JavaScript bundle from the current app source.
 * Gradle runs this before packaging. A matching fingerprint can skip Metro.
 * Version codes 20023 and 30053 refuse any bundle other than the accepted candidate.
 */
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  assertNoStaleAsset,
  buildManifest,
  generatedBundlePaths,
  missingPackagedDrawables,
  packagingAllowed,
  readGitHead,
  sha256,
  sourceFingerprint,
  verifyBundleState,
} from "./android-bundle-lib.mjs";

const mobileRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const repoRoot = path.resolve(mobileRoot, "..", "..");
const inspectOnly = process.argv.includes("--inspect");

function bundleFlavor() {
  const index = process.argv.indexOf("--flavor");
  if (index < 0) return undefined;
  const value = process.argv[index + 1];
  if (value !== "dev" && value !== "production") fail(`unknown bundle flavor ${value ?? ""}`);
  return value;
}

function fail(message) {
  console.error(message);
  process.exit(1);
}

function readExisting(paths) {
  if (!fs.existsSync(paths.bundle) || !fs.existsSync(paths.manifest)) return null;
  try {
    return {
      bundleBuffer: fs.readFileSync(paths.bundle),
      manifest: JSON.parse(fs.readFileSync(paths.manifest, "utf8")),
    };
  } catch {
    return null;
  }
}

function sameFingerprint(existing, fingerprint, flavor) {
  if (!existing) return false;
  if ((existing.manifest.flavor ?? "") !== (flavor ?? "")) return false;
  if (existing.manifest.sourceFingerprint !== fingerprint) return false;
  return sha256(existing.bundleBuffer) === existing.manifest.bundleSha256;
}

function runMetro(paths, flavor) {
  fs.mkdirSync(paths.dir, { recursive: true });
  fs.rmSync(paths.metroRes, { recursive: true, force: true });
  fs.mkdirSync(paths.metroRes, { recursive: true });
  const cli = path.join(mobileRoot, "node_modules", "react-native", "cli.js");
  if (!fs.existsSync(cli)) fail(`React Native CLI is missing at ${cli}`);
  execFileSync(
    process.execPath,
    [
      cli,
      "bundle",
      "--platform",
      "android",
      "--dev",
      "false",
      "--minify",
      "true",
      "--entry-file",
      "index.js",
      "--bundle-output",
      paths.bundle,
      "--assets-dest",
      paths.metroRes,
      "--reset-cache",
      "--max-workers",
      "1",
    ],
    {
      cwd: mobileRoot,
      stdio: "inherit",
      env: {
        ...process.env,
        COPYFILE_DISABLE: "1",
        ...(flavor ? { HOUZZAT_BUNDLE_FLAVOR: flavor } : {}),
      },
    },
  );
}

function main() {
  assertNoStaleAsset(mobileRoot);
  const flavor = bundleFlavor();
  const paths = generatedBundlePaths(mobileRoot);
  const gradleText = fs.readFileSync(path.join(mobileRoot, "android", "app", "build.gradle"), "utf8");
  const fingerprint = sourceFingerprint(mobileRoot);
  const existing = readExisting(paths);
  if (sameFingerprint(existing, fingerprint, flavor)) {
    if (!inspectOnly) {
      const allowed = packagingAllowed(gradleText, existing.manifest.bundleSha256, flavor);
      if (!allowed.ok) fail(allowed.failures.join("\n"));
    }
    const reused = verifyBundleState({
      bundleBuffer: existing.bundleBuffer,
      manifest: existing.manifest,
      sourceFingerprint: fingerprint,
      gradleText: inspectOnly ? null : gradleText,
      flavor,
    });
    if (!reused.ok) fail(reused.failures.join("\n"));
    console.log(`android bundle verified without Metro: ${existing.manifest.bundleSha256}`);
    return;
  }

  runMetro(paths, flavor);
  const missing = missingPackagedDrawables(
    paths.metroRes,
    path.join(mobileRoot, "android", "app", "src", "main", "res"),
  );
  if (missing.length > 0) {
    fail(
      `Metro emitted drawable resources that are not already packaged:\n${missing.join("\n")}`,
    );
  }

  const bundleBuffer = fs.readFileSync(paths.bundle);
  const manifest = buildManifest({
    bundleBuffer,
    fingerprint,
    gitCommit: readGitHead(repoRoot),
    flavor,
  });
  fs.writeFileSync(paths.manifest, `${JSON.stringify(manifest, null, 2)}\n`);
  const verified = verifyBundleState({
    bundleBuffer,
    manifest,
    sourceFingerprint: fingerprint,
    gradleText: inspectOnly ? null : gradleText,
    flavor,
  });
  if (!verified.ok) fail(verified.failures.join("\n"));
  if (!inspectOnly) {
    const allowed = packagingAllowed(gradleText, manifest.bundleSha256, flavor);
    if (!allowed.ok) fail(allowed.failures.join("\n"));
  }
  console.log(`android bundle generated: ${manifest.bundleSha256}`);
}

main();
