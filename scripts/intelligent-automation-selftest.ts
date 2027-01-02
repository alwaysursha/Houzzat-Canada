/**
 * Focused Intelligent Follow-up Automation checks.
 * Run: pnpm intelligent-automation:selftest
 */

import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  INTELLIGENT_AUTOMATION_DEFAULTS,
  automationIdempotencyKey,
  existingTaskBlocksAutomation,
  isUnansweredCustomerMessage,
  isUnreadDistinctFromUnanswered,
  leadEligibleForAutomation,
  triggerIsAfterActivation,
} from "../src/lib/intelligent-automation/policy";
import { INTELLIGENCE_HOT_MIN } from "../src/lib/agent/lead-intelligence";
import { CHAT_UNREAD_REMINDER_CRON } from "../src/lib/conversations/agent-unread-reminder-cron";

function read(path: string) {
  return readFileSync(path, "utf8");
}

function testDefaultsDisabledAndVerified() {
  assert.equal(INTELLIGENT_AUTOMATION_DEFAULTS.length, 13);
  for (const key of [
    "new_high_match",
    "price_reduction_interest",
    "high_intent_reactivation",
    "property_specific_follow_up",
  ]) {
    const rule = INTELLIGENT_AUTOMATION_DEFAULTS.find((item) => item.key === key);
    assert.ok(rule);
    assert.equal(rule?.notifyStaff, true);
    assert.equal(rule?.createTask, true);
    assert.equal(rule?.serviceFlow, false);
  }
  const notifyKeys = new Set([
    "daily_priority_summary",
    "new_high_match",
    "price_reduction_interest",
    "high_intent_reactivation",
    "property_specific_follow_up",
  ]);
  for (const rule of INTELLIGENT_AUTOMATION_DEFAULTS) {
    assert.equal(rule.notifyStaff, notifyKeys.has(rule.key));
  }
  const hot = INTELLIGENT_AUTOMATION_DEFAULTS.find(
    (rule) => rule.key === "hot_threshold",
  );
  assert.equal(hot?.threshold, INTELLIGENCE_HOT_MIN);
  const migration = read(
    "prisma/migrations/20270101130000_intelligent_followup_automation/migration.sql",
  );
  assert.match(migration, /CREATE TABLE "IntelligentAutomationRule"/);
  assert.match(migration, /"enabled" BOOLEAN NOT NULL DEFAULT false/);
  assert.match(migration, /"activated" BOOLEAN NOT NULL DEFAULT false/);
  assert.doesNotMatch(migration, /INSERT INTO "Lead"/);
  assert.doesNotMatch(migration, /INSERT INTO "AgentTask"/);
}

function testUnreadVersusUnanswered() {
  const customerAt = new Date("2027-01-01T12:00:00.000Z");
  const readAt = new Date("2027-01-01T12:05:00.000Z");
  const replyAt = new Date("2027-01-01T12:10:00.000Z");
  const readButUnanswered = isUnreadDistinctFromUnanswered({
    lastCustomerAt: customerAt,
    lastAgentAt: null,
    agentLastReadAt: readAt,
  });
  assert.equal(readButUnanswered.unread, false);
  assert.equal(readButUnanswered.unanswered, true);
  assert.equal(
    isUnansweredCustomerMessage({
      lastCustomerAt: customerAt,
      lastAgentAt: replyAt,
    }),
    false,
  );
}

function testSafetyGates() {
  assert.equal(
    leadEligibleForAutomation({ status: "CONTACTED", serviceFlow: false }).ok,
    false,
  );
  assert.equal(
    leadEligibleForAutomation({ status: "CONTACTED", serviceFlow: true }).ok,
    true,
  );
  assert.equal(
    leadEligibleForAutomation({ status: "UNSUBSCRIBED", serviceFlow: false }).ok,
    false,
  );
  assert.equal(
    leadEligibleForAutomation({ status: "UNSUBSCRIBED", serviceFlow: true }).ok,
    true,
  );
  assert.equal(
    triggerIsAfterActivation({
      triggerAt: new Date("2026-12-01T00:00:00.000Z"),
      activatedAt: new Date("2027-01-01T00:00:00.000Z"),
    }),
    false,
  );
  assert.equal(
    existingTaskBlocksAutomation({
      title: "Call uncontacted lead: Ada",
      body: "manual",
      ruleKey: "new_lead_uncontacted",
      plannedTitle: "Call uncontacted lead: Ada",
    }),
    true,
  );
  assert.equal(
    existingTaskBlocksAutomation({
      title: "Marketing follow-up",
      body: "automation:new_lead_uncontacted",
      ruleKey: "new_lead_uncontacted",
      plannedTitle: "Call uncontacted lead: Ada",
    }),
    true,
  );
  const key = automationIdempotencyKey({
    workspaceId: "ws1",
    ruleKey: "hot_threshold",
    subjectId: "lead1",
    stamp: "2027-01-01",
  });
  assert.equal(key, "ws1:hot_threshold:lead1:2027-01-01");
}

function testReuseAndIsolation() {
  const engine = read("src/lib/intelligent-automation/engine.ts");
  assert.match(engine, /computeHotnessMap/);
  assert.match(engine, /prisma.agentTask.create/);
  assert.match(engine, /idempotencyKey/);
  assert.match(engine, /authorizeStaffRecipientForLead/);
  assert.match(engine, /workspaceId: input.workspaceId/);
  assert.doesNotMatch(engine, /sendMarketingEmail/);
  assert.doesNotMatch(engine, /sendMarketingSms/);
  assert.doesNotMatch(engine, /status: \"CONTACTED\"/);
  assert.match(engine, /classification !== \"HOT\"/);

  const events = read("src/lib/notifications/staff-events.ts");
  assert.match(events, /computeHotnessMap/);
  assert.match(events, /classification !== \"HOT\"/);
  assert.doesNotMatch(events, /if \(distinct < 3\) return/);

  const runner = read("scripts/run-monitors-mac.sh");
  assert.match(runner, /pnpm monitors:run/);
  assert.match(runner, /pnpm verify-email-nudge:run/);
  assert.match(runner, /pnpm marketing:run/);
  assert.match(runner, /pnpm intelligent-automation:run \|\| true/);

  const marketing = read("src/components/agent/MarketingCentreClient.tsx");
  assert.match(marketing, /Intelligent Automation/);

  const tasks = read("src/app/(agent)/agent/tasks/page.tsx");
  assert.match(tasks, /task.body/);

  const mobile = read("src/app/api/mobile/v2/tasks/route.ts");
  assert.match(mobile, /body: task.body/);

  assert.equal(
    CHAT_UNREAD_REMINDER_CRON.schedule,
    "unscheduled (manual / future LaunchAgent)",
  );
  const mac = read("scripts/run-monitors-mac.sh");
  assert.doesNotMatch(mac, /chat-unread-reminders/);
}

function main() {
  testDefaultsDisabledAndVerified();
  testUnreadVersusUnanswered();
  testSafetyGates();
  testReuseAndIsolation();
  console.log("intelligent-automation-selftest: ok");
}

main();
