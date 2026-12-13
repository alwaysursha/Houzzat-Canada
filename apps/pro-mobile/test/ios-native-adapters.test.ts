/**
 * iOS native adapters: permission policy, push routing, and module contracts.
 * Run: node --import tsx test/ios-native-adapters.test.ts
 */

import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { leadListPrintHtml } from "../src/lib/lead-list-paging";
import { shouldRequestIosNotificationPermission } from "../src/lib/os-notification-permission-policy";
import { resolveStaffPushTarget } from "../src/lib/push-href";
import {
  publishPushNavigation,
  subscribePushNavigation,
} from "../src/lib/push-navigation";
import { voiceMultipart } from "../src/lib/voice-upload";

const root = join(__dirname, "..");

function read(rel: string): string {
  return readFileSync(join(root, rel), "utf8");
}

assert.equal(shouldRequestIosNotificationPermission("notDetermined"), true);
assert.equal(shouldRequestIosNotificationPermission("denied"), false);
assert.equal(shouldRequestIosNotificationPermission("authorized"), false);
assert.equal(shouldRequestIosNotificationPermission("provisional"), false);
assert.equal(shouldRequestIosNotificationPermission("ephemeral"), false);

assert.deepEqual(
  resolveStaffPushTarget({
    href: "/agent/chats?lead=lead_1",
    type: "chat_message",
    leadId: "lead_1",
    messageId: "msg_1",
  }),
  { kind: "chat", leadId: "lead_1" },
);
assert.deepEqual(
  resolveStaffPushTarget({
    href: "/agent/open-lead/lead_2",
    type: "online_lead",
    leadId: "lead_2",
  }),
  { kind: "lead", leadId: "lead_2" },
);
assert.equal(
  resolveStaffPushTarget({ href: "", type: "chat_message" }).kind,
  "chat-unavailable",
);
assert.deepEqual(
  resolveStaffPushTarget({
    href: "/agent/open-lead/synthetic-lead",
    type: "lead_online",
    leadId: "synthetic-lead",
  }),
  { kind: "lead", leadId: "synthetic-lead" },
);
assert.deepEqual(
  resolveStaffPushTarget({ href: "/agent/tasks", type: "appointment" }),
  { kind: "tasks" },
);
assert.equal(
  resolveStaffPushTarget({ href: "javascript:alert(1)", type: "chat_message" }).kind,
  "chat-unavailable",
);

let openings = 0;
const stopNavigation = subscribePushNavigation(() => {
  openings += 1;
});
publishPushNavigation({
  href: "/agent/chats?lead=synthetic-unavailable",
  type: "chat_message",
  leadId: "synthetic-unavailable",
  messageId: "synthetic-msg-1",
});
publishPushNavigation({
  href: "/agent/chats?lead=synthetic-unavailable",
  type: "chat_message",
  leadId: "synthetic-unavailable",
  messageId: "synthetic-msg-1",
});
assert.equal(openings, 1);
stopNavigation();

const printed = leadListPrintHtml([
  {
    customer: { name: "Synthetic Buyer", phone: "000-000-0000" },
    status: "NEW",
  },
]);
assert.ok(printed.includes("HouzzatPRO leads"));
assert.ok(printed.includes("Synthetic Buyer"));
assert.equal(printed.includes("<script"), false);

const voiceBody = voiceMultipart({
  audio: Uint8Array.from([0, 1, 2, 3]),
  durationMs: 1200,
  uploadId: "synthetic-upload",
});
assert.ok(voiceBody.contentType.startsWith("multipart/form-data"));
const voiceText = new TextDecoder().decode(voiceBody.bytes);
assert.ok(voiceText.includes('filename="note.m4a"'));
assert.ok(voiceText.includes("Content-Type: audio/mp4"));

const bridge = read("src/lib/fcm-bridge.ts");
assert.ok(bridge.includes('Platform.OS === "ios"'));
const registration = read("src/lib/push-registration.ts");
assert.ok(registration.includes('Platform.OS === "ios" ? "ios" : "android"'));
const play = read("src/lib/play-app-update.ts");
assert.ok(play.includes('Platform.OS === "ios"'));

const info = read("ios/HouzzatPro/Info.plist");
assert.ok(info.includes("NSMicrophoneUsageDescription"));
assert.equal(info.includes("NSCameraUsageDescription"), false);
assert.equal(info.includes("NSPhotoLibraryUsageDescription"), false);
assert.ok(info.includes("<key>NSAllowsArbitraryLoads</key>\n\t\t<false/>"));

assert.equal(existsSync(join(root, "ios/HouzzatPro/GoogleService-Info.plist")), false);

const fcm = read("ios/HouzzatProNative/HouzzatProFcm.m");
assert.ok(fcm.includes("UNAuthorizationStatusDenied"));
assert.ok(fcm.includes("PUSH_UNCONFIGURED"));
assert.ok(fcm.includes("deliverSyntheticOpen"));
assert.equal(bridge.includes("deliverSyntheticOpen"), false);

const voice = read("ios/HouzzatProNative/HouzzatProVoice.m");
assert.ok(voice.includes("kAudioFormatMPEG4AAC"));
assert.ok(voice.includes(".m4a"));
assert.ok(voice.includes("MIC_DENIED"));

const pdf = read("ios/HouzzatProNative/HouzzatProPdf.m");
assert.ok(pdf.includes("UIActivityViewController"));
const print = read("ios/HouzzatProNative/HouzzatProPrint.m");
assert.ok(print.includes("UIMarkupTextPrintFormatter"));
assert.equal(print.includes("WKWebView"), false);

const photo = read("ios/HouzzatProNative/HouzzatProPhoto.m");
assert.ok(photo.includes("PHPickerViewController"));
assert.ok(photo.includes("cropPortrait"));

console.log("ios-native-adapters-ok");
