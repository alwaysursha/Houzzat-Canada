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

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
function read(rel: string) {
  return readFileSync(join(root, rel), "utf8");
}

assert.equal(isEligibleMarketingWorkspaceStatus("ACTIVE"), true);
assert.equal(isEligibleMarketingWorkspaceStatus("TRIAL"), true);
assert.equal(isEligibleMarketingWorkspaceStatus("SUSPENDED"), false);

assert.equal(campaignChannelAllowsStep("EMAIL", "SMS"), false);
assert.equal(campaignChannelAllowsStep("COMBINED", "SMS"), true);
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

const enroll = read("src/lib/marketing/enrollments.ts");
assert.match(enroll, /enrollLeadInCampaign/);
assert.match(enroll, /workspaceId: input.workspaceId/);
assert.match(enroll, /canAccessLead/);

const monitors = read("src/app/api/cron/monitors/route.ts");
assert.match(monitors, /runMarketingWorkerTick/);

console.log("marketing-automation:selftest ok");
