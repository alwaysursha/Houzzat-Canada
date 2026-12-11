/**
 * Add Lead welcome handling and Play update decisions.
 * These checks do not start a device, an emulator, or a release build.
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import {
  readDuplicateLead,
  sendWelcomeEmailField,
  welcomeEmailNotice,
} from "../src/lib/add-lead-submit";
import {
  dialerBlocksPlayUpdate,
  messageComposerBlocksPlayUpdate,
  planPlayAppUpdate,
} from "../src/lib/play-app-update-policy";

const root = path.resolve(__dirname, "..");

function read(relative: string): string {
  return readFileSync(path.join(root, relative), "utf8");
}

function testWelcomeCheckbox() {
  const sheet = read("src/components/AddLeadSheet.tsx");
  const welcome = sheet.indexOf("Send Welcome Email to this lead");
  const advanced = sheet.indexOf("Advanced Settings");
  assert.ok(welcome > 0 && advanced > welcome);
  assert.match(sheet, /const \[sendWelcome, setSendWelcome\] = useState\(false\)/);
  assert.equal(sendWelcomeEmailField(false).sendWelcomeEmail, false);
  assert.equal(sendWelcomeEmailField(true).sendWelcomeEmail, true);
  assert.equal(sheet.includes("sms"), false);
  assert.equal(sheet.includes('"/leads"'), false);
}

function testWelcomeNotices() {
  assert.equal(welcomeEmailNotice("sent"), "Welcome Email sent");
  assert.equal(welcomeEmailNotice("queued"), "Welcome Email queued");
  assert.equal(welcomeEmailNotice("skipped"), "Lead created, no Welcome Email sent");
  assert.equal(
    welcomeEmailNotice("failed"),
    "Lead created, but Welcome Email could not be sent",
  );
  assert.equal(welcomeEmailNotice(undefined), "Lead created, no Welcome Email sent");
  const screen = read("src/screens/LeadsScreen.tsx");
  const created = screen.indexOf('Alert.alert("Lead created"');
  const open = screen.indexOf("openLeadSurface(result.data.leadId)");
  assert.ok(created > 0 && open > created);
  assert.equal(screen.includes("welcomeEmailNotice(result.data.welcomeEmail)"), true);
}

function testDuplicates() {
  const hidden = readDuplicateLead({
    code: "LEAD_ALREADY_EXISTS",
    message: "A lead with this email or phone already exists in this workspace.",
    matches: [{ field: "email" }, { field: "phone", leadId: "lead-visible" }],
  });
  assert.equal(hidden?.leadId, "lead-visible");
  assert.equal(hidden?.message.includes("already exists"), true);
  assert.equal("email" in (hidden ?? {}), false);

  const noId = readDuplicateLead({
    code: "LEAD_ALREADY_EXISTS",
    message: "A lead with this email or phone already exists in this workspace.",
    matches: [{ field: "phone" }],
  });
  assert.equal(noId?.leadId, null);

  assert.equal(readDuplicateLead({ code: "VALIDATION_ERROR" }), null);
  assert.equal(readDuplicateLead(null), null);

  const screen = read("src/screens/LeadsScreen.tsx");
  assert.equal(screen.includes('text: "Open lead"'), true);
  const openAt = screen.indexOf('text: "Open lead"');
  const stayClosed = screen.indexOf("setAddOpen(false);", openAt);
  const openLead = screen.indexOf("openLeadSurface(leadId);", openAt);
  assert.ok(openAt > 0 && stayClosed > openAt && openLead > stayClosed);
}

function testPlayPolicy() {
  const base = {
    devFlavor: false,
    installedFromPlay: true,
    updateAvailable: true,
    priority: 0,
    busy: false,
  };
  assert.equal(planPlayAppUpdate(base), "flexible");
  assert.equal(planPlayAppUpdate({ ...base, priority: 4 }), "immediate");
  assert.equal(planPlayAppUpdate({ ...base, priority: 5, busy: true }), "none");
  assert.equal(planPlayAppUpdate({ ...base, devFlavor: true, priority: 5 }), "none");
  assert.equal(planPlayAppUpdate({ ...base, installedFromPlay: false }), "none");
  assert.equal(dialerBlocksPlayUpdate("idle"), false);
  assert.equal(dialerBlocksPlayUpdate("pending_return"), true);
  assert.equal(dialerBlocksPlayUpdate("open"), true);
  assert.equal(
    messageComposerBlocksPlayUpdate({ draft: "", sending: false }),
    false,
  );
  assert.equal(
    messageComposerBlocksPlayUpdate({ draft: "Hello", sending: false }),
    true,
  );
  assert.equal(
    messageComposerBlocksPlayUpdate({ draft: "  ", sending: false, recording: true }),
    true,
  );

  const moduleSource = read("android/app/src/main/java/com/houzzat/pro/PlayAppUpdateModule.kt");
  assert.equal(moduleSource.includes("completeUpdate()"), true);
  assert.equal(moduleSource.includes("InstallStatus.DOWNLOADED"), true);
  assert.equal(moduleSource.includes("http"), false);
  assert.equal(moduleSource.includes(".apk"), false);
  assert.equal(moduleSource.includes("updatePriority() >= 4"), true);
  const gradle = read("android/app/build.gradle");
  assert.equal(gradle.includes('applicationId "com.houzzat.pro"'), true);
  assert.equal(gradle.includes('applicationId "com.houzzat.pro.dev"'), true);
  assert.equal(gradle.includes("versionCode 20018"), true);
  assert.equal(gradle.includes('versionName "2.0.2"'), true);
}

function main() {
  testWelcomeCheckbox();
  testWelcomeNotices();
  testDuplicates();
  testPlayPolicy();
  console.log("add-lead-play-update-ok");
}

main();
