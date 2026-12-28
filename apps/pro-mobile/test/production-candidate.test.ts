/**
 * Production flavor keeps the existing com.houzzat.pro Firebase client.
 * Dev stays a separate package with push disabled.
 *
 * Run from apps/pro-mobile:
 *   pnpm exec tsx --tsconfig tsconfig.runtime.json test/production-candidate.test.ts
 */

import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

function read(rel: string): string {
  return readFileSync(rel, "utf8");
}

const gradle = read("android/app/build.gradle");
const devManifest = read("android/app/src/dev/AndroidManifest.xml");
const mainManifest = read("android/app/src/main/AndroidManifest.xml");
const mainStrings = read("android/app/src/main/res/values/strings.xml");
const devStrings = read("android/app/src/dev/res/values/strings.xml");
const variant = read("src/lib/app-variant.ts");
const perf = read("src/lib/dev-perf.ts");
const app = read("App.tsx");
const web = read("src/screens/WebCrmScreen.tsx");
const services = read("android/app/google-services.json");

assert.equal(services.includes('"package_name": "com.houzzat.pro"'), true);
assert.equal(services.includes("com.houzzat.pro.dev"), false);
assert.equal(services.includes('"project_id": "houzzat-aa1b0"'), true);

assert.equal(gradle.includes('applicationId "com.houzzat.pro"'), true);
assert.equal(gradle.includes('applicationId "com.houzzat.pro.dev"'), true);
assert.equal(gradle.includes('versionCode 20029'), true);
assert.equal(gradle.includes('versionCode 20028'), false);
assert.equal(gradle.includes('versionCode 20027'), false);
assert.equal(gradle.includes('versionCode 20026'), false);
assert.equal(gradle.includes('versionCode 20025'), false);
assert.equal(gradle.includes('versionCode 20024'), false);
assert.equal(gradle.includes('versionCode 20022'), false);
assert.equal(gradle.includes('versionCode 20020'), false);
assert.equal(gradle.includes('versionName "2.1.5"'), true);
assert.equal(gradle.includes('versionName "2.1.4"'), false);
assert.equal(gradle.includes('versionName "2.1.3"'), false);
assert.equal(gradle.includes('versionName "2.1.2"'), false);
assert.equal(gradle.includes('versionName "2.1.1"'), false);
assert.equal(gradle.includes('versionName "2.1.0"'), false);
assert.equal(gradle.includes('versionName "2.0.5"'), false);
assert.equal(gradle.includes('versionName "2.0.3"'), false);
assert.equal(gradle.includes('versionCode 20019'), false);
assert.equal(gradle.includes('versionCode 20018'), false);
assert.equal(gradle.includes('versionCode 20015'), true);
assert.equal(gradle.includes('versionCode 30053'), true);
assert.equal(gradle.includes('versionCode 30052'), false);
assert.equal(gradle.includes('versionCode 30050'), false);
assert.equal(gradle.includes('versionCode 30047'), false);
assert.equal(gradle.includes('versionCode 30046'), false);
assert.equal(gradle.includes('versionCode 30042'), false);
assert.equal(gradle.includes('versionCode 30041'), false);
assert.equal(gradle.includes('versionCode 30040'), false);
assert.equal(gradle.includes('versionCode 30039'), false);
assert.equal(gradle.includes('versionCode 30038'), false);
assert.equal(gradle.includes('versionCode 30037'), false);
assert.equal(gradle.includes('versionCode 30036'), false);
assert.equal(gradle.includes('versionCode 30035'), false);
assert.equal(gradle.includes('versionCode 30034'), false);
assert.equal(gradle.includes('versionCode 30033'), false);
assert.equal(gradle.includes('versionCode 30032'), false);
assert.equal(gradle.includes('versionCode 30031'), false);
assert.equal(gradle.includes('versionCode 30030'), false);
assert.equal(gradle.includes('versionCode 30029'), false);
assert.equal(gradle.includes('versionCode 30028'), false);
assert.equal(gradle.includes('versionCode 30027'), false);
assert.equal(gradle.includes('versionCode 30026'), false);
assert.equal(gradle.includes('versionCode 30025'), false);
assert.equal(gradle.includes('versionCode 30024'), false);
assert.equal(gradle.includes('versionCode 30023'), false);
assert.equal(gradle.includes('versionCode 30022'), false);
assert.equal(gradle.includes('versionCode 30021'), false);
assert.equal(gradle.includes('versionCode 30020'), false);
assert.equal(gradle.includes('versionCode 30019'), false);
assert.equal(gradle.includes('versionCode 30018'), false);
assert.equal(gradle.includes('versionCode 30017'), false);
assert.equal(gradle.includes('versionCode 30016'), false);
assert.equal(gradle.includes('versionCode 30015'), false);
assert.equal(gradle.includes('versionCode 30014'), false);
assert.equal(gradle.includes('versionCode 30013'), false);
assert.equal(gradle.includes('versionCode 30012'), false);
assert.equal(gradle.includes('versionCode 30011'), false);
assert.equal(gradle.includes('versionCode 30010'), false);
assert.equal(gradle.includes('versionCode 30009'), false);
assert.equal(gradle.includes('versionCode 30008'), false);
assert.equal(gradle.includes('versionCode 30007'), false);
assert.equal(gradle.includes('versionCode 30006'), false);
assert.equal(gradle.includes('versionCode 30005'), false);
assert.equal(gradle.includes('versionCode 30004'), false);
assert.equal(gradle.includes('versionCode 30003'), false);
assert.equal(gradle.includes('versionCode 30002'), false);
assert.equal(gradle.includes('versionCode 30001'), false);
assert.equal(gradle.includes('versionName "3.0.0-dev"'), true);
assert.equal(gradle.includes('buildConfigField "boolean", "PUSH_ENABLED", "true"'), true);
assert.equal(gradle.includes('buildConfigField "boolean", "PUSH_ENABLED", "false"'), true);
assert.equal(gradle.includes('buildConfigField "boolean", "PERF_LOGS", "false"'), true);
assert.equal(gradle.includes('buildConfigField "boolean", "DEV_FLAVOR", "true"'), true);
assert.equal(gradle.includes('name.contains("dev") && name.contains("googleservices")'), true);

assert.equal(devManifest.includes("FirebaseInitProvider"), true);
assert.equal(devManifest.includes('tools:node="remove"'), true);
assert.equal(mainManifest.includes("HouzzatProFirebaseMessagingService"), true);
assert.equal(mainManifest.includes("POST_NOTIFICATIONS"), true);
assert.equal(mainManifest.includes("houzzat_pro_alerts"), true);
assert.equal(mainManifest.includes('tools:node="remove"'), false);

assert.equal(mainStrings.includes(">HouzzatPRO<"), true);
assert.equal(devStrings.includes(">HouzzatPRO Staging<"), true);

assert.equal(variant.includes("consumeLegacyWebSessionReset"), true);
assert.equal(variant.includes("document.cookie"), false);
assert.equal(variant.includes("CookieManager"), false);
assert.equal(app.includes("resetLegacyWebViewJarOnce"), true);
assert.equal(perf.includes("isPerfLoggingEnabled"), true);
assert.equal(read("index.js").includes("installNativeVariant()"), true);
assert.equal(read("src/lib/variant-flags.ts").includes("react-native"), false);
assert.equal(web.includes("appDisplayName()"), true);
assert.equal(web.includes("HouzzatPRO Dev"), false);
assert.equal(gradle.includes("generateAndroidJsBundle"), true);
assert.equal(gradle.includes("rejectStaleAndroidJsBundle"), true);
assert.equal(gradle.includes("generated/android-js"), true);

console.log("production-candidate-ok");
