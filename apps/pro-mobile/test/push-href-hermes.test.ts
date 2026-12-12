/**
 * Chat notification routing must not call Hermes URLSearchParams.get.
 * That method throws "URLSearchParams.get is not implemented" on device.
 *
 * Run from apps/pro-mobile:
 *   pnpm exec tsx --tsconfig tsconfig.runtime.json test/push-href-hermes.test.ts
 */

import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { buildChatsInboxQuery } from "../src/lib/chats-response";
import { readQueryParam } from "../src/lib/query-string";
import {
  planNotificationIntent,
  resolvePushNavTarget,
  resolveStaffPushTarget,
  type NotificationPresence,
} from "../src/lib/push-href";

const pushHrefSource = readFileSync("src/lib/push-href.ts", "utf8");
const chatsSource = readFileSync("src/lib/chats-response.ts", "utf8");
const timelineSource = readFileSync("src/lib/lead-timeline.ts", "utf8");
assert.equal(pushHrefSource.includes("URLSearchParams"), false);
assert.equal(chatsSource.includes("URLSearchParams"), false);
assert.equal(timelineSource.includes("URLSearchParams"), false);
assert.equal(pushHrefSource.includes("open-lead"), true);

class HermesURLSearchParams {
  constructor(_init?: unknown) {}
  get(_name: string): string | null {
    throw new Error("URLSearchParams.get is not implemented");
  }
  set(_name: string, _value: string): void {
    throw new Error("URLSearchParams.set is not implemented");
  }
}

const originalURLSearchParams = globalThis.URLSearchParams;
globalThis.URLSearchParams = HermesURLSearchParams as unknown as typeof URLSearchParams;

try {
  const leadId = "lead_123";
  const encoded = "lead%20ok";

  assert.equal(readQueryParam("lead=lead_123&other=1", "lead"), leadId);
  assert.equal(readQueryParam("?a=1&lead=first&lead=second#frag", "lead"), "first");
  assert.equal(readQueryParam("lead=%ZZ&lead=kept", "lead"), "kept");
  assert.equal(readQueryParam("lead=", "lead"), "");
  assert.equal(readQueryParam("other=1", "lead"), null);
  assert.equal(readQueryParam("lead=a%2Fb", "lead"), "a/b");

  assert.deepEqual(resolvePushNavTarget(`/agent/open-lead/${leadId}`), {
    kind: "lead",
    leadId,
  });
  assert.deepEqual(resolvePushNavTarget("/agent/open-lead/lead%2D1"), {
    kind: "lead",
    leadId: "lead-1",
  });
  assert.deepEqual(resolvePushNavTarget("/agent/open-lead/%E0%A4%A"), { kind: "home" });

  assert.deepEqual(
    resolveStaffPushTarget({
      href: `/agent/chats?lead=${leadId}&unread=1`,
      type: "chat_message",
      leadId: "other_lead",
    }),
    { kind: "chat", leadId },
  );
  assert.deepEqual(
    resolveStaffPushTarget({
      href: `/agent/chats?lead=${leadId}#thread`,
      type: "chat_message",
    }),
    { kind: "chat", leadId },
  );
  assert.deepEqual(resolveStaffPushTarget({ href: `/agent/chats?lead=${encoded}` }), {
    kind: "chats",
  });
  assert.deepEqual(
    resolveStaffPushTarget({ href: "/agent/chats?lead=lead%2D1", type: "chat_message" }),
    { kind: "chat", leadId: "lead-1" },
  );
  assert.deepEqual(resolveStaffPushTarget({ href: "/agent/chats?lead=%ZZ" }).kind, "chats");
  assert.equal(
    resolveStaffPushTarget({ href: "/agent/chats?lead=%ZZ", type: "chat_message" }).kind,
    "chat-unavailable",
  );
  assert.deepEqual(
    resolveStaffPushTarget({
      href: "/agent/chats?lead=%ZZ",
      type: "chat_message",
      leadId,
    }),
    { kind: "chat", leadId },
  );
  assert.deepEqual(resolveStaffPushTarget({ href: "/agent/chats?lead=" }).kind, "chats");
  assert.deepEqual(resolveStaffPushTarget({ href: "/agent/chats" }).kind, "chats");
  assert.equal(
    resolveStaffPushTarget({ href: null, type: "chat_message" }).kind,
    "chat-unavailable",
  );
  assert.deepEqual(resolvePushNavTarget("https://evil.example/agent/chats?lead=lead_123").kind, "home");
  assert.deepEqual(resolvePushNavTarget("/agent/settings?lead=lead_123").kind, "home");
  assert.deepEqual(resolvePushNavTarget("/agent/leads?lead=lead_9&tab=1"), {
    kind: "lead",
    leadId: "lead_9",
  });

  const presences: NotificationPresence[] = ["foreground", "background", "cold-start"];
  for (const presence of presences) {
    const plan = planNotificationIntent({
      presence,
      href: `/agent/chats?lead=${leadId}`,
    });
    assert.equal(plan.retainCurrentScreen, false);
    assert.deepEqual(plan.target, { kind: "chat", leadId });
  }

  assert.equal(
    buildChatsInboxQuery({ q: "ada", filter: "unread", cursor: "c1" }),
    "?q=ada&filter=unread&cursor=c1",
  );
} finally {
  globalThis.URLSearchParams = originalURLSearchParams;
}

console.log("push-href-hermes-ok");
