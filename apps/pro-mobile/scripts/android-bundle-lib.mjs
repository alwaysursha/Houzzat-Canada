/**
 * Android JS bundle fingerprint, generation checks, and APK assessment.
 * Freshness is the source fingerprint plus the packaged bytes. Marker strings
 * are an additional baseline check.
 */
import { createHash } from "node:crypto";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

export const BUNDLE_SETTINGS = Object.freeze({
  platform: "android",
  entryFile: "index.js",
  dev: false,
  minify: true,
  hermesBytecode: false,
});

export const STALE_203_BUNDLE_SHA256 =
  "c03bd07af189358aded2604f0564dbeeb63251036fa49482da28599bb70b25c9";

export const PREVIOUS_204_BUNDLE_SHA256 =
  "32f2101e99bd693fdb6c3f407c0a9761be535152554ecc3a2bd6c5d4b8f9f8d1";

export const ACCEPTED_BUNDLE_SHA256 =
  "3ed925de7d8f044f2f37f0eade77eedb747da78576d4bed743695e7a35d822b3";

export const UPLOAD_CERT_SHA256 =
  "2af97335bd273c57f9d0690f7135c73a75b99decf8e612dcfe253022ecb93b95";

export const SOURCE_COMMIT = "2be0718af6032ad81cc58af3687783ba34503a83";

export const PREVIOUS_ANDROID_BASELINE =
  "a43b09648b10da0d2e6e23e3c628a3599d771c7f";

export const ACCEPTED_PRODUCTION = Object.freeze({
  flavor: "production",
  packageName: "com.houzzat.pro",
  versionName: "2.0.5",
  versionCode: "20023",
  certificateSha256: UPLOAD_CERT_SHA256,
  bundleSha256: ACCEPTED_BUNDLE_SHA256,
  firebaseProjectId: "houzzat-aa1b0",
  sourceCommit: SOURCE_COMMIT,
});

export const ACCEPTED_DEV = Object.freeze({
  flavor: "dev",
  packageName: "com.houzzat.pro.dev",
  versionName: "3.0.0-dev",
  versionCode: "30053",
  certificateSha256: UPLOAD_CERT_SHA256,
  bundleSha256: ACCEPTED_BUNDLE_SHA256,
  firebaseProjectId: null,
  sourceCommit: SOURCE_COMMIT,
});

export const REQUIRED_BUNDLE_MARKERS = Object.freeze([
  "Quick Modules",
  "Engagements",
  "LaunchpadDeskSections",
  "optional with an email",
  "Sold price unavailable",
  "Leased price unavailable",
  "Could not share this viewing plan.",
  "Print PDF",
  "Sold Conditional",
  "For Lease",
  "Inq:",
  "No listings in your service areas.",
  "keyboardVerticalOffset",
  "readQueryParam",
  "chat-unavailable",
  "__DEV__=false",
]);

export const FORBIDDEN_BUNDLE_SNIPPETS = Object.freeze([
  "i+=32768)o+=String.fromCharCode.apply",
  "AgentServicesComingSoonBanner",
]);

const IMPORT_RE =
  /(?:import|export)\s+(?:type\s+)?(?:[^'"\n]*?\s+from\s+)?['"](\.[^'"]+)['"]|import\s*\(\s*['"](\.[^'"]+)['"]\s*\)|require\(\s*['"](\.[^'"]+)['"]\s*\)/g;

const SOURCE_EXTENSIONS = [".ts", ".tsx", ".js", ".jsx", ".mjs", ".cjs", ".json"];

export function sha256(bytes) {
  return createHash("sha256").update(bytes).digest("hex");
}

export function bundleOutputRelativeDir() {
  return path.join("android", "app", "build", "generated", "android-js");
}

export function staleAssetRelativePath() {
  return path.join("android", "app", "src", "main", "assets", "index.android.bundle");
}

export function generatedBundlePaths(mobileRoot) {
  const dir = path.join(mobileRoot, bundleOutputRelativeDir());
  return {
    dir,
    bundle: path.join(dir, "index.android.bundle"),
    manifest: path.join(dir, "android-bundle-manifest.json"),
    metroRes: path.join(mobileRoot, "android", "app", "build", "generated", "metro-res"),
  };
}

export function fingerprintFromDigests(entries, settings = BUNDLE_SETTINGS) {
  const lines = entries
    .map((entry) => `${entry.rel}\0${entry.sha256}`)
    .sort();
  lines.push(`settings\0${JSON.stringify(settings)}`);
  return sha256(lines.join("\n"));
}

function repoRootFromMobile(mobileRoot) {
  return path.resolve(mobileRoot, "..", "..");
}

function toRepoRelative(repoRoot, filePath) {
  const rel = path.relative(repoRoot, filePath);
  if (rel.startsWith("..") || path.isAbsolute(rel)) {
    throw new Error(`Bundle input is outside the repository: ${filePath}`);
  }
  return rel.split(path.sep).join("/");
}

function resolveRelativeSpecifier(fromFile, spec) {
  const base = path.resolve(path.dirname(fromFile), spec);
  const candidates = [
    base,
    ...SOURCE_EXTENSIONS.map((ext) => base + ext),
    ...SOURCE_EXTENSIONS.map((ext) => path.join(base, `index${ext}`)),
  ];
  for (const candidate of candidates) {
    if (fs.existsSync(candidate) && fs.statSync(candidate).isFile()) return candidate;
  }
  return null;
}

function importedSpecifiers(sourceText) {
  const specs = [];
  for (const match of sourceText.matchAll(IMPORT_RE)) {
    const spec = match[1] || match[2] || match[3];
    if (spec) specs.push(spec);
  }
  return specs;
}

function addFile(files, repoRoot, filePath) {
  const rel = toRepoRelative(repoRoot, filePath);
  if (rel.includes("/node_modules/") || rel.startsWith("node_modules/")) return;
  files.set(rel, filePath);
}

export function collectBundleInputFiles(mobileRoot) {
  const repoRoot = repoRootFromMobile(mobileRoot);
  const files = new Map();
  const explicit = [
    path.join(mobileRoot, "index.js"),
    path.join(mobileRoot, "App.tsx"),
    path.join(mobileRoot, "app.json"),
    path.join(mobileRoot, "metro.config.js"),
    path.join(mobileRoot, "babel.config.js"),
    path.join(mobileRoot, "package.json"),
    path.join(repoRoot, "package.json"),
    path.join(repoRoot, "pnpm-lock.yaml"),
    path.join(mobileRoot, "src/lib/cma-studio-dev-api.production.ts"),
  ];
  for (const filePath of explicit) {
    if (!fs.existsSync(filePath)) {
      throw new Error(`Missing bundle input: ${filePath}`);
    }
    addFile(files, repoRoot, filePath);
  }

  const queue = [path.join(mobileRoot, "index.js")];
  const seen = new Set();
  while (queue.length > 0) {
    const filePath = queue.pop();
    if (seen.has(filePath)) continue;
    seen.add(filePath);
    if (!fs.existsSync(filePath) || !fs.statSync(filePath).isFile()) continue;
    addFile(files, repoRoot, filePath);
    const ext = path.extname(filePath);
    if (!SOURCE_EXTENSIONS.includes(ext) || ext === ".json") continue;
    const text = fs.readFileSync(filePath, "utf8");
    for (const spec of importedSpecifiers(text)) {
      const resolved = resolveRelativeSpecifier(filePath, spec);
      if (!resolved) continue;
      if (!seen.has(resolved)) queue.push(resolved);
    }
  }

  if (files.size > 5000) {
    throw new Error(`Bundle fingerprint walked ${files.size} files`);
  }
  return { repoRoot, files };
}

export function sourceFingerprint(mobileRoot) {
  const { files } = collectBundleInputFiles(mobileRoot);
  const entries = [];
  for (const [rel, filePath] of files) {
    entries.push({ rel, sha256: sha256(fs.readFileSync(filePath)) });
  }
  return fingerprintFromDigests(entries);
}

export function assertNoStaleAsset(mobileRoot) {
  const stale = path.join(mobileRoot, staleAssetRelativePath());
  if (fs.existsSync(stale)) {
    throw new Error(
      "Refusing src/main/assets/index.android.bundle. Release JavaScript is generated into android/app/build/generated/android-js and that source path cannot be packaged.",
    );
  }
}

export function readFlavorVersion(gradleText, flavor) {
  const match = gradleText.match(new RegExp(`${flavor}\\s*\\{([^}]*)\\}`));
  const body = match?.[1] ?? "";
  return {
    versionCode: body.match(/versionCode\s+(\d+)/)?.[1] ?? "",
    versionName: body.match(/versionName\s+"([^"]+)"/)?.[1] ?? "",
  };
}

export function packagingAllowed(gradleText, bundleSha256, flavor) {
  const production = readFlavorVersion(gradleText, "production");
  const dev = readFlavorVersion(gradleText, "dev");
  const failures = [];
  const lockProduction = flavor !== "dev";
  const lockDev = flavor !== "production";
  if (production.versionCode !== "20023" && Number(production.versionCode) < 20023) {
    failures.push(`production versionCode ${production.versionCode || "missing"} is below 20023`);
  }
  if (dev.versionCode !== "30053" && Number(dev.versionCode) < 30053) {
    failures.push(`dev versionCode ${dev.versionCode || "missing"} is below 30053`);
  }
  if (lockProduction && production.versionCode === "20023" && bundleSha256 !== ACCEPTED_BUNDLE_SHA256) {
    failures.push(
      "versionCode 20023 is the accepted production candidate and this bundle does not match its packaged SHA-256",
    );
  }
  if (lockDev && dev.versionCode === "30053" && bundleSha256 !== ACCEPTED_BUNDLE_SHA256) {
    failures.push(
      "versionCode 30053 is the accepted development candidate and this bundle does not match its packaged SHA-256",
    );
  }
  if (bundleSha256 === STALE_203_BUNDLE_SHA256) {
    failures.push("bundle is the rejected Production 2.0.3 asset");
  }
  return { ok: failures.length === 0, failures, production, dev };
}

export function assessBundleText(text) {
  const failures = [];
  for (const marker of REQUIRED_BUNDLE_MARKERS) {
    if (!text.includes(marker)) failures.push(`missing bundle marker: ${marker}`);
  }
  for (const snippet of FORBIDDEN_BUNDLE_SNIPPETS) {
    if (text.includes(snippet)) failures.push(`forbidden bundle snippet: ${snippet}`);
  }
  return failures;
}

export function verifyBundleState({
  bundleBuffer,
  manifest,
  sourceFingerprint: fingerprint,
  gradleText,
  flavor,
}) {
  const failures = [];
  if (!bundleBuffer || bundleBuffer.length === 0) failures.push("JavaScript bundle is missing");
  if (!manifest || manifest.schema !== 1) failures.push("bundle manifest is missing or has the wrong schema");
  if (bundleBuffer && bundleBuffer.length > 0) {
    const digest = sha256(bundleBuffer);
    if (manifest && manifest.bundleSha256 !== digest) {
      failures.push("bundle bytes do not match the build manifest SHA-256");
    }
    if (digest === STALE_203_BUNDLE_SHA256) {
      failures.push("bundle is the rejected Production 2.0.3 asset");
    }
    const text = bundleBuffer.toString("utf8");
    failures.push(...assessBundleText(text));
    if (
      flavor === "production" &&
      text.includes(
        "CMA Studio is not on the production API. Use an isolated test server that contains this feature branch.",
      )
    ) {
      failures.push("production bundle contains the retired CMA production refusal");
    }
    if (gradleText) failures.push(...packagingAllowed(gradleText, digest, flavor).failures);
  }
  if (manifest && fingerprint && manifest.sourceFingerprint !== fingerprint) {
    failures.push("bundle manifest does not match the current source fingerprint");
  }
  if (manifest?.settings) {
    for (const key of Object.keys(BUNDLE_SETTINGS)) {
      if (manifest.settings[key] !== BUNDLE_SETTINGS[key]) {
        failures.push(`bundle setting ${key} is ${String(manifest.settings[key])}`);
      }
    }
  }
  return { ok: failures.length === 0, failures };
}

export function buildManifest({ bundleBuffer, fingerprint, gitCommit, flavor }) {
  return {
    schema: 1,
    bundleSha256: sha256(bundleBuffer),
    bundleBytes: bundleBuffer.length,
    sourceFingerprint: fingerprint,
    gitCommit: gitCommit ?? null,
    flavor: flavor ?? "",
    settings: { ...BUNDLE_SETTINGS },
    invocation: { maxWorkers: 1, resetCache: true },
  };
}

export function readGitHead(repoRoot) {
  try {
    return execFileSync("git", ["rev-parse", "HEAD"], {
      cwd: repoRoot,
      encoding: "utf8",
      stdio: ["ignore", "pipe", "ignore"],
    }).trim();
  } catch {
    return null;
  }
}

function productionFirebaseClient(googleServices) {
  const clients = googleServices?.client;
  if (!Array.isArray(clients)) return null;
  return (
    clients.find((client) => client?.client_info?.android_client_info?.package_name === "com.houzzat.pro") ??
    null
  );
}

export function expectedFirebaseClientId(googleServices) {
  return productionFirebaseClient(googleServices)?.client_info?.mobilesdk_app_id ?? null;
}

export function assessAndroidApk(facts, expected) {
  const failures = [];
  if (facts.packageName !== expected.packageName) {
    failures.push(`package ${facts.packageName || "missing"} != ${expected.packageName}`);
  }
  if (facts.versionName !== expected.versionName) {
    failures.push(`versionName ${facts.versionName || "missing"} != ${expected.versionName}`);
  }
  if (String(facts.versionCode) !== String(expected.versionCode)) {
    failures.push(`versionCode ${facts.versionCode || "missing"} != ${expected.versionCode}`);
  }
  const cert = (facts.certificateSha256 || "").toLowerCase();
  if (cert !== expected.certificateSha256.toLowerCase()) {
    failures.push("signing certificate does not match the HouzzatPRO upload key");
  }
  if (!facts.embeddedBundleSha256) {
    failures.push("APK has no embedded assets/index.android.bundle");
  } else if (facts.embeddedBundleSha256 !== expected.bundleSha256) {
    failures.push(
      `embedded bundle ${facts.embeddedBundleSha256} != expected ${expected.bundleSha256}`,
    );
  }
  if (facts.embeddedBundleSha256 === STALE_203_BUNDLE_SHA256) {
    failures.push("embedded bundle is the rejected Production 2.0.3 asset");
  }
  if (
    facts.buildInputBundleSha256 &&
    facts.buildInputBundleSha256 !== facts.embeddedBundleSha256
  ) {
    failures.push("packaged bundle differs from the verified build input");
  }
  if (facts.bundleText != null) failures.push(...assessBundleText(facts.bundleText));
  if (expected.firebaseProjectId) {
    if (facts.firebaseProjectIdPresent !== true) {
      failures.push(`Firebase project ${expected.firebaseProjectId} is not in the APK`);
    }
    if (facts.firebaseClientPresent !== true) {
      failures.push("production Firebase Android client is not in the APK");
    }
  }
  if (expected.requireSourceFingerprint) {
    if (!facts.embeddedSourceFingerprint) {
      failures.push("APK is missing android-bundle-manifest.json");
    } else if (facts.embeddedSourceFingerprint !== facts.currentSourceFingerprint) {
      failures.push("embedded source fingerprint does not match this checkout");
    }
  }
  return { ok: failures.length === 0, failures };
}

export function releaseManifestDocument(facts, expected) {
  return {
    schema: 1,
    verdict: "pass",
    flavor: expected.flavor,
    packageName: facts.packageName,
    versionName: facts.versionName,
    versionCode: Number(facts.versionCode),
    certificateSha256: (facts.certificateSha256 || "").toLowerCase(),
    embeddedBundleSha256: facts.embeddedBundleSha256,
    expectedBundleSha256: expected.bundleSha256,
    bundleBytes: facts.bundleBytes ?? null,
    sourceCommit: expected.sourceCommit,
    previousAndroidBaseline: PREVIOUS_ANDROID_BASELINE,
    sourceFingerprint: expected.requireSourceFingerprint ? facts.currentSourceFingerprint ?? null : null,
    firebaseProjectId: expected.firebaseProjectId,
    hermesBytecode: false,
    dev: false,
  };
}

function unescapeSdkDir(value) {
  return value.trim().replaceAll("\\:", ":").replaceAll("\\\\", "\\");
}

export function findAndroidSdk(mobileRoot) {
  const candidates = [process.env.ANDROID_HOME, process.env.ANDROID_SDK_ROOT].filter(Boolean);
  const propsPath = path.join(mobileRoot, "android", "local.properties");
  if (fs.existsSync(propsPath)) {
    const text = fs.readFileSync(propsPath, "utf8");
    const match = text.match(/^sdk\.dir=(.*)$/m);
    if (match?.[1]) candidates.push(unescapeSdkDir(match[1]));
  }
  candidates.push(path.join(process.env.HOME || "", "Library", "Android", "sdk"));
  for (const candidate of candidates) {
    if (candidate && fs.existsSync(path.join(candidate, "build-tools"))) return candidate;
  }
  return null;
}

export function findBuildTool(sdk, tool) {
  const root = path.join(sdk, "build-tools");
  const versions = fs
    .readdirSync(root)
    .filter((name) => fs.existsSync(path.join(root, name, tool)))
    .sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));
  const version = versions.at(-1);
  if (!version) return null;
  return path.join(root, version, tool);
}

export function extractZipEntry(apkPath, entryName) {
  return execFileSync("unzip", ["-p", apkPath, entryName], {
    maxBuffer: 32 * 1024 * 1024,
    stdio: ["ignore", "pipe", "ignore"],
  });
}

function bufferIncludesText(buffer, text) {
  if (buffer.includes(Buffer.from(text))) return true;
  return buffer.includes(Buffer.from(text, "utf16le"));
}

export function readApkFacts(apkPath, mobileRoot, googleServices) {
  const sdk = findAndroidSdk(mobileRoot);
  if (!sdk) throw new Error("Android SDK not found");
  const aapt = findBuildTool(sdk, "aapt");
  const apksigner = findBuildTool(sdk, "apksigner");
  if (!aapt || !apksigner) throw new Error("aapt or apksigner is missing from build-tools");

  const badging = execFileSync(aapt, ["dump", "badging", apkPath], { encoding: "utf8" });
  const packageLine = badging.split("\n").find((line) => line.startsWith("package:")) ?? "";
  const packageName = packageLine.match(/name='([^']+)'/)?.[1] ?? "";
  const versionCode = packageLine.match(/versionCode='([^']+)'/)?.[1] ?? "";
  const versionName = packageLine.match(/versionName='([^']+)'/)?.[1] ?? "";
  const certText = execFileSync(apksigner, ["verify", "--print-certs", apkPath], { encoding: "utf8" });
  const certificateSha256 =
    certText.match(/Signer #1 certificate SHA-256 digest:\s*([0-9a-fA-F]+)/)?.[1]?.toLowerCase() ?? "";

  let bundleBuffer = null;
  try {
    bundleBuffer = extractZipEntry(apkPath, "assets/index.android.bundle");
  } catch {
    bundleBuffer = null;
  }
  let embeddedManifest = null;
  try {
    embeddedManifest = JSON.parse(extractZipEntry(apkPath, "assets/android-bundle-manifest.json").toString("utf8"));
  } catch {
    embeddedManifest = null;
  }

  const clientId = expectedFirebaseClientId(googleServices);
  const projectId = googleServices?.project_info?.project_id ?? "";
  const apkBytes = fs.readFileSync(apkPath);
  return {
    packageName,
    versionCode,
    versionName,
    certificateSha256,
    embeddedBundleSha256: bundleBuffer ? sha256(bundleBuffer) : "",
    bundleBytes: bundleBuffer?.length ?? 0,
    bundleText: bundleBuffer ? bundleBuffer.toString("utf8") : null,
    embeddedSourceFingerprint: embeddedManifest?.sourceFingerprint ?? null,
    buildInputBundleSha256: embeddedManifest?.bundleSha256 ?? null,
    firebaseProjectIdPresent: projectId ? bufferIncludesText(apkBytes, projectId) : false,
    firebaseClientPresent: clientId ? bufferIncludesText(apkBytes, clientId) : false,
  };
}

const DRAWABLE_NAME = /^[a-z][a-z0-9_]*\.(png|jpg|jpeg|webp|gif|xml)$/;

export function missingPackagedDrawables(generatedResDir, packagedResDir) {
  if (!fs.existsSync(generatedResDir)) return [];
  const missing = [];
  const walk = (dir) => {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        walk(full);
        continue;
      }
      if (!DRAWABLE_NAME.test(entry.name)) continue;
      const packaged = walkExists(packagedResDir, entry.name);
      if (!packaged) missing.push(entry.name);
    }
  };
  walk(generatedResDir);
  return missing;
}

function walkExists(dir, basename) {
  if (!fs.existsSync(dir)) return false;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory() && walkExists(full, basename)) return true;
    if (entry.isFile() && entry.name === basename) return true;
  }
  return false;
}
