/**
 * Notification taps route the same way in foreground, background, and cold start.
 * A resume with no notification keeps the current screen.
 *
 * Run from apps/pro-mobile:
 *   pnpm exec tsx --tsconfig tsconfig.runtime.json test/notification-intent.test.ts
 */

import assert from "node:assert/strict";
import {
  planBackgroundResume,
  planNotificationIntent,
  type NotificationPresence,
} from "../src/lib/push-href";

const presences: NotificationPresence[] = ["foreground", "background", "cold-start"];
const href = "/agent/chats?lead=lead_123";

for (const presence of presences) {
  const plan = planNotificationIntent({ presence, href });
  assert.equal(plan.retainCurrentScreen, false);
  assert.equal(plan.leaveCommandCentre, true);
  assert.deepEqual(plan.target, { kind: "chat", leadId: "lead_123" });
}

assert.deepEqual(planNotificationIntent({ presence: "cold-start", href: "/agent/chats" }).target, {
  kind: "chats",
});
assert.deepEqual(planNotificationIntent({ presence: "background", href: "/agent/tasks" }).target, {
  kind: "tasks",
});
assert.deepEqual(
  planNotificationIntent({ presence: "foreground", href: "/agent/leads?lead=lead_9" }).target,
  { kind: "lead", leadId: "lead_9" },
);
assert.equal(planNotificationIntent({ presence: "cold-start", href: "https://app.houzzatpro.com" }).target.kind, "home");

const retained = planBackgroundResume(null);
assert.equal(retained.retainCurrentScreen, true);
assert.equal("target" in retained, false);
assert.equal(planBackgroundResume("   ").retainCurrentScreen, true);

const resumed = planBackgroundResume(href);
assert.equal(resumed.retainCurrentScreen, false);
if (!resumed.retainCurrentScreen) {
  assert.equal(resumed.target.kind, "chat");
}

console.log("notification-intent-ok");
