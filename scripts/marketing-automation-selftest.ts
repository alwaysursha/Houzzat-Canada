/**
 * Marketing Centre selftest.
 * Run: pnpm marketing-automation:selftest
 * No production mutation, outbound send, or credential print.
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import {
  campaignChannelAllowsStep,
  deliveryMustNotResend,
  isEligibleMarketingWorkspaceStatus,
  marketingDeliveryIdempotencyKey,
  validateCampaignSteps,
  workerMaySend,
} from "@/lib/marketing/types";
import {
  designatedMarketingTestEmail,
  isDesignatedMarketingTestEmail,
} from "@/lib/marketing/test-contacts";
import {
  campaignEligibleForStage,
  eventTriggerMayActivate,
  eventTriggerMayFire,
  isContactedOrLater,
  leadAllowsLegacyOutreachSms,
  outreachMustStop,
  quietHoursDelayMinutes,
  resolveCampaignOutreachClass,
} from "@/lib/marketing/policy";
import { PLATFORM_LIBRARY_DEFAULTS } from "@/lib/marketing/library-defaults";
import { renderMarketingTemplate } from "@/lib/marketing/render";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
function read(rel: string) {
  return readFileSync(join(root, rel), "utf8");
}

assert.equal(isEligibleMarketingWorkspaceStatus("ACTIVE"), true);
assert.equal(isEligibleMarketingWorkspaceStatus("TRIAL"), true);
assert.equal(isEligibleMarketingWorkspaceStatus("SUSPENDED"), false);

assert.equal(campaignChannelAllowsStep("EMAIL", "SMS"), false);
assert.equal(campaignChannelAllowsStep("COMBINED", "SMS"), true);
assert.equal(campaignChannelAllowsStep("EMAIL", "TASK"), true);
assert.equal(
  validateCampaignSteps("COMBINED", [
    { channel: "EMAIL", delayMinutes: 0, subject: "Hello", body: "Body" },
    { channel: "SMS", delayMinutes: 15, body: "Hi" },
    { channel: "TASK", delayMinutes: 30, subject: "Review", body: "Follow up" },
  ]),
  null,
);

assert.equal(isContactedOrLater("CONTACTED"), true);
assert.equal(isContactedOrLater("NEW_LEAD"), false);
assert.equal(
  outreachMustStop({ leadStatus: "CONTACTED", outreachClass: "INTRODUCTORY" }),
  true,
);
assert.equal(
  outreachMustStop({ leadStatus: "CONTACTED", outreachClass: "SERVICE" }),
  true,
);
assert.equal(
  outreachMustStop({
    leadStatus: "CONTACTED",
    outreachClass: "RELATIONSHIP",
    pipelineStage: "NEW_LEAD",
  }),
  true,
);
assert.equal(
  outreachMustStop({
    leadStatus: "CONTACTED",
    libraryKey: "new_buyer_welcome",
    outreachClass: "SERVICE",
  }),
  true,
);
assert.equal(
  outreachMustStop({
    leadStatus: "CONTACTED",
    libraryKey: "long_term_buyer_nurture",
  }),
  false,
);
assert.equal(
  outreachMustStop({
    leadStatus: "APPT_MET",
    libraryKey: "viewing_follow_up",
  }),
  false,
);
assert.equal(
  outreachMustStop({
    leadStatus: "PAST_CLIENT",
    libraryKey: "past_client_follow_up",
  }),
  false,
);
assert.equal(
  outreachMustStop({ leadStatus: "UNSUBSCRIBED", outreachClass: "RELATIONSHIP" }),
  true,
);
assert.equal(
  resolveCampaignOutreachClass({
    pipelineStage: "NEW_LEAD",
    outreachClass: "SERVICE",
  }),
  "INTRODUCTORY",
);
assert.equal(
  campaignEligibleForStage(
    { libraryKey: "new_buyer_welcome", pipelineStage: "NEW_LEAD" },
    "CONTACTED",
  ),
  false,
);
assert.equal(
  campaignEligibleForStage(
    { libraryKey: "viewing_follow_up", pipelineStage: "APPT_MET" },
    "APPT_MET",
  ),
  true,
);
assert.equal(
  campaignEligibleForStage(
    { pipelineStage: "CONTACTED", outreachClass: "SERVICE" },
    "CONTACTED",
  ),
  false,
);
assert.equal(
  eventTriggerMayActivate({
    libraryKey: "birthday_wishes",
    triggerKind: "EVENT",
    triggerEvent: "BIRTHDAY",
  }),
  false,
);
assert.equal(
  eventTriggerMayFire(
    {
      libraryKey: "home_valuation_follow_up",
      triggerKind: "EVENT",
      triggerEvent: "HOME_VALUATION",
    },
    "HOME_VALUATION",
  ),
  true,
);
assert.equal(
  eventTriggerMayFire(
    {
      libraryKey: "home_valuation_follow_up",
      triggerKind: "EVENT",
      triggerEvent: "HOME_VALUATION",
    },
    "OPEN_HOUSE",
  ),
  false,
);
assert.equal(leadAllowsLegacyOutreachSms("CONTACTED"), false);
assert.equal(leadAllowsLegacyOutreachSms("NEW_LEAD"), true);
assert.equal(
  quietHoursDelayMinutes({
    now: new Date("2026-12-30T08:00:00.000Z"),
    start: null,
    end: null,
  }),
  null,
);
assert.equal(PLATFORM_LIBRARY_DEFAULTS.length >= 14, true);
assert.equal(
  PLATFORM_LIBRARY_DEFAULTS.some((item) => item.libraryKey === "birthday_wishes" && !item.triggerActive),
  true,
);
assert.equal(
  PLATFORM_LIBRARY_DEFAULTS.some(
    (item) => item.libraryKey === "closing_anniversary" && !item.triggerActive,
  ),
  true,
);
assert.equal(
  renderMarketingTemplate("Hi {{firstName}} from {{businessName}}", {
    firstName: "Sam",
    agentName: "Alex",
    businessName: "North Team",
    websiteUrl: "https://example.test",
  }),
  "Hi Sam from North Team",
);
assert.equal(
  PLATFORM_LIBRARY_DEFAULTS.some((item) =>
    item.steps.some((step) => /Ali Syed|Bruce Bell|Ahsan Wali|Houzzat\.com/i.test(step.body)),
  ),
  false,
);
assert.equal(
  validateCampaignSteps("EMAIL", [
    { channel: "EMAIL", delayMinutes: 0, subject: "Hello", body: "Body" },
  ]),
  null,
);
assert.equal(
  validateCampaignSteps("COMBINED", [
    { channel: "EMAIL", delayMinutes: 0, subject: "Hello", body: "Body" },
  ])?.includes("email step and one SMS"),
  true,
);

assert.equal(
  workerMaySend({
    globalPaused: false,
    workspaceEnabled: true,
    workspacePaused: false,
    campaignStatus: "DRAFT",
  }),
  false,
);
assert.equal(
  workerMaySend({
    globalPaused: true,
    workspaceEnabled: true,
    workspacePaused: false,
    campaignStatus: "ACTIVE",
  }),
  false,
);
assert.equal(
  workerMaySend({
    globalPaused: false,
    workspaceEnabled: true,
    workspacePaused: false,
    campaignStatus: "ACTIVE",
  }),
  true,
);

assert.equal(deliveryMustNotResend("SENDING"), true);
assert.equal(deliveryMustNotResend("SENT"), true);
assert.equal(deliveryMustNotResend("FAILED"), false);
assert.equal(marketingDeliveryIdempotencyKey("enr1", "stp1"), "enr1:stp1");

assert.equal(designatedMarketingTestEmail({}), null);
assert.equal(
  isDesignatedMarketingTestEmail("qa@example.com", {
    MARKETING_TEST_EMAIL: "qa@example.com",
  }),
  true,
);
assert.equal(
  isDesignatedMarketingTestEmail("lead@example.com", {
    MARKETING_TEST_EMAIL: "qa@example.com",
  }),
  false,
);

const schema = read("prisma/schema.prisma");
assert.match(schema, /model MarketingCampaign/);
assert.match(schema, /status\s+MarketingCampaignStatus\s+@default\(DRAFT\)/);
assert.match(schema, /idempotencyKey String\s+@unique/);
assert.match(schema, /lastWorkerAt/);
assert.match(schema, /workerLockUntil/);

const migration = read(
  "prisma/migrations/20261230140000_marketing_automation_centre/migration.sql",
);
assert.match(migration, /CREATE TABLE "MarketingCampaign"/);
assert.doesNotMatch(migration, /INSERT INTO "MarketingEnrollment"/);
assert.doesNotMatch(migration, /INSERT INTO "MarketingCampaign"/);

const worker = read("src/lib/marketing/worker.ts");
assert.match(worker, /campaign: \{ status: "ACTIVE" \}/);
assert.match(worker, /deliveryMustNotResend/);
assert.match(worker, /workspaceId/);
assert.match(worker, /claimMarketingWorkerLock/);
assert.match(worker, /eventTriggerMayFire/);
assert.match(worker, /resolveCampaignOutreachClass/);

const enroll = read("src/lib/marketing/enrollments.ts");
assert.match(enroll, /enrollLeadInCampaign/);
assert.match(enroll, /workspaceId: input.workspaceId/);
assert.match(enroll, /canAccessLead/);

const monitors = read("src/app/api/cron/monitors/route.ts");
assert.match(monitors, /runMarketingWorkerTick/);

const pipelineMigration = read(
  "prisma/migrations/20261230160000_pipeline_marketing_automation/migration.sql",
);
assert.match(pipelineMigration, /CREATE TABLE "MarketingPlatformCampaign"/);
assert.match(pipelineMigration, /CREATE TABLE "MarketingPipelineAssignment"/);
assert.doesNotMatch(pipelineMigration, /INSERT INTO "MarketingEnrollment"/);
assert.doesNotMatch(pipelineMigration, /UPDATE "Lead"/);

const pipeline = read("src/lib/marketing/pipeline.ts");
assert.match(pipeline, /enabledAt/);
assert.match(pipeline, /createdAt < assignment.enabledAt/);
assert.match(pipeline, /contacted_policy/);
assert.match(pipeline, /campaignEligibleForStage/);
assert.match(pipeline, /PIPELINE_INELIGIBLE/);

const runner = read("scripts/run-monitors-mac.sh");
assert.match(runner, /pnpm monitors:run/);
assert.match(runner, /pnpm verify-email-nudge:run/);
assert.match(runner, /pnpm marketing:run/);
assert.match(runner, /houzzat-marketing.lock/);

const installer = read("scripts/macos/install-monitors-launchagent.sh");
assert.match(installer, /marketing:run/);
assert.doesNotMatch(installer, /cat >"\$RUN_SH"/);
assert.match(installer, /refusing to install/);

const lockMigration = read(
  "prisma/migrations/20261230190000_marketing_worker_lock/migration.sql",
);
assert.match(lockMigration, /lastWorkerAt/);
assert.doesNotMatch(lockMigration, /INSERT INTO "MarketingEnrollment"/);
assert.doesNotMatch(lockMigration, /UPDATE "Lead"/);

const workerPipeline = read("src/lib/marketing/worker.ts");
assert.match(workerPipeline, /outreachMustStop/);
assert.match(workerPipeline, /sweepPipelineEnrollments/);
assert.match(workerPipeline, /welcome_already_sent/);
assert.match(workerPipeline, /introduction_sms_already_sent/);
assert.match(workerPipeline, /campaignVersion/);

const send = read("src/lib/marketing/send.ts");
assert.match(send, /smsClass: "marketing"/);
assert.match(send, /communicationCategory: "marketing"/);
assert.doesNotMatch(send, /smsClass: "conversational"/);

const execute = read("src/lib/sms/automations/execute.ts");
assert.match(execute, /CONTACTED_POLICY/);
assert.match(execute, /leadAllowsLegacyOutreachSms/);

const inbound = read("src/lib/sms/inbound.ts");
assert.match(inbound, /pauseMarketingOnCustomerReply/);

console.log("marketing-automation:selftest ok");
