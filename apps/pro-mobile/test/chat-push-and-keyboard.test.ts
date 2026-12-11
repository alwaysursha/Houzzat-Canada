/**
 * Chat notification routing and composer overlap.
 * Run from apps/pro-mobile:
 *   pnpm exec tsx --tsconfig tsconfig.runtime.json test/chat-push-and-keyboard.test.ts
 */

import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { keyboardOverlapLift } from "../src/lib/keyboard-overlap";
import { resolveStaffPushTarget } from "../src/lib/push-href";

const leadId = "cmxi0bghc001h07laax9rbr5w";

assert.deepEqual(
  resolveStaffPushTarget({
    href: `/agent/chats?lead=${leadId}`,
    type: "chat_message",
  }),
  { kind: "chat", leadId },
);

assert.deepEqual(
  resolveStaffPushTarget({
    href: "/agent/chats",
    type: "chat_message",
    leadId,
  }),
  { kind: "chat", leadId },
);

assert.deepEqual(
  resolveStaffPushTarget({
    href: "",
    type: "chat_message",
    leadId,
  }),
  { kind: "chat", leadId },
);

assert.equal(
  resolveStaffPushTarget({ href: "", type: "chat_message" }).kind,
  "chat-unavailable",
);

assert.equal(
  resolveStaffPushTarget({ href: "/agent/tasks", type: "task_due", leadId }).kind,
  "tasks",
);

assert.equal(
  resolveStaffPushTarget({
    href: "/agent/chats",
    type: "chat_message",
    leadId: "../other",
  }).kind,
  "chat-unavailable",
);

assert.equal(
  keyboardOverlapLift({
    frameBottom: 800,
    keyboardHeight: 0,
    keyboardTop: null,
    windowHeight: 800,
    screenHeight: 900,
  }),
  0,
);

assert.equal(
  keyboardOverlapLift({
    frameBottom: 700,
    keyboardHeight: 320,
    keyboardTop: 480,
    windowHeight: 800,
    screenHeight: 900,
  }),
  260,
);

const chats = readFileSync("src/screens/ChatsScreen.tsx", "utf8");
const pollAt = chats.indexOf("refreshOpenThread()");
assert.ok(pollAt > 0);
assert.ok(chats.includes("if (!visible) return;"));
assert.ok(chats.includes("if (!visibleRef.current) return;"));
assert.ok(chats.includes("if (!keyboardOpen || !pinBottom.current) return;"));
assert.ok(chats.includes("ConversationKeyboardFrame"));
assert.ok(chats.includes("peekConversationSession"));
assert.ok(chats.includes("This conversation isn't available."));
assert.equal(chats.includes("keyboardLift"), false);

const frame = readFileSync("src/components/ConversationKeyboardFrame.tsx", "utf8");
assert.ok(frame.includes("keyboardOverlapLift"));
assert.ok(frame.includes("paddingBottom: lift"));
assert.ok(frame.indexOf("measureInWindow") < frame.indexOf("paddingBottom: lift"));

const leadChat = readFileSync("src/screens/LeadDetailScreen.tsx", "utf8");
assert.ok(leadChat.includes("ConversationKeyboardFrame"));
assert.ok(leadChat.includes("readContactUpdateRequestState"));

const shell = readFileSync("src/screens/AgentShell.tsx", "utf8");
assert.equal(shell.includes("ctx.chatsKeyboardOpen && focused === \"Chats\""), false);
assert.ok(shell.includes("chatsThreadOpen && activeRoute === \"Chats\""));
assert.ok(shell.includes("focusChatsTab"));

const activity = readFileSync(
  "android/app/src/main/java/com/houzzat/pro/MainActivity.kt",
  "utf8",
);
assert.ok(activity.includes("FcmModule.captureIntent(intent)"));

console.log("chat-push-and-keyboard-ok");
