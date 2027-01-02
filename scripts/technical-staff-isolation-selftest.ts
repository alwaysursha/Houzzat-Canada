/**
 * Technical Staff isolation from consumer workflows.
 * Synthetic source checks only. Does not create accounts or touch production.
 * Run: pnpm technical-staff-isolation:selftest
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");

function read(rel: string) {
  return readFileSync(join(root, rel), "utf8");
}

function testRequireCustomerUserExcludesTechnicalStaff() {
  const account = read("src/lib/account.ts");
  assert.match(account, /userIsTechnicalStaff/);
  assert.match(account, /excludeTechnicalStaffCustomer/);
  assert.match(account, /sessionUserIsTechnicalStaff/);
  assert.match(account, /technicalStaffConsumerDeniedResponse/);
  assert.doesNotMatch(account, /role:\s*"AGENT"/);
  assert.doesNotMatch(account, /role:\s*"ADMIN"/);
}

function testContactEndpointsDenyTechnicalStaff() {
  const status = read("src/app/api/account/contact-status/route.ts");
  const contact = read("src/app/api/account/contact/route.ts");
  assert.match(status, /sessionUserIsTechnicalStaff/);
  assert.match(status, /technicalStaffConsumerDeniedResponse/);
  assert.match(contact, /sessionUserIsTechnicalStaff/);
  assert.match(contact, /technicalStaff: true/);
}

function testSessionKeepsTechnicalStaffAuthenticated() {
  const me = read("src/app/api/me/route.ts");
  assert.match(me, /userIsTechnicalStaff/);
  assert.match(me, /technicalStaff: true/);

  const authSource = read("src/lib/auth.ts");
  assert.match(authSource, /token\.isTechnicalStaff/);
  assert.match(authSource, /session\.user\.isTechnicalStaff/);
  assert.match(authSource, /userIsTechnicalStaff/);

  const types = read("src/types/next-auth.d.ts");
  assert.match(types, /isTechnicalStaff\?: boolean/);
}

function testConsumerPromptsSkipTechnicalStaff() {
  const reminder = read("src/components/account/ContactUpdateReminder.tsx");
  assert.match(reminder, /isTechnicalStaff/);
  assert.match(reminder, /role === "ADMIN" \|\| role === "AGENT" \|\| isTechnicalStaff/);

  const providers = read("src/components/Providers.tsx");
  assert.match(providers, /ConsumerWorkflowGate/);
  assert.match(providers, /ContactUpdateReminder/);
  assert.match(providers, /OptionalPhoneOtpOffer/);
  assert.match(providers, /CustomerWelcomeChatScheduler/);

  const access = read("src/app/api/account/access/route.ts");
  assert.match(access, /userIsTechnicalStaff/);
  assert.match(access, /needsEmailVerification: false/);
}

function testAnalyticsAndMarketingSkipTechnicalStaff() {
  const activity = read("src/lib/analytics/record-activity.ts");
  assert.match(activity, /userIsTechnicalStaff/);
  assert.match(activity, /hasTechnicalSupportCookie/);

  const beacon = read("src/app/api/analytics/beacon/route.ts");
  assert.match(beacon, /userIsTechnicalStaff/);
  assert.match(beacon, /suppressed: true/);

  const enroll = read("src/lib/marketing/enrollments.ts");
  assert.match(enroll, /userIsTechnicalStaff/);
  const pipeline = read("src/lib/marketing/pipeline.ts");
  assert.match(pipeline, /userIsTechnicalStaff/);
  assert.doesNotMatch(pipeline, /await import\(/);

  const leadActivity = read("src/lib/crm/record-lead-activity.ts");
  assert.match(leadActivity, /userIsTechnicalStaff/);
}

function testTechnicianIdentityIsUnchanged() {
  const createStaff = read("src/lib/technical-support/admin.ts");
  assert.match(createStaff, /role: "BUYER"/);
  assert.match(createStaff, /workspaceId: null/);
  assert.doesNotMatch(createStaff, /role: "AGENT"/);
  assert.doesNotMatch(createStaff, /role: "ADMIN"/);

  const layout = read("src/app/(account)/account/layout.tsx");
  assert.match(layout, /userIsTechnicalStaff/);
  assert.match(layout, /TECHNICAL_STAFF_PORTAL_PATH/);

  const technicalPage = read("src/app/(marketing)/pro/technical/page.tsx");
  assert.match(technicalPage, /loadActiveTechnicalStaffForUser/);
  assert.doesNotMatch(technicalPage, /requireCustomerUser/);
}

function testOrdinaryCustomerAndAgentAuthRemain() {
  const reminder = read("src/components/account/ContactUpdateReminder.tsx");
  assert.match(reminder, /\/api\/account\/contact-status/);
  assert.match(reminder, /role === "ADMIN" \|\| role === "AGENT"/);

  const leads = read("src/app/api/leads/route.ts");
  assert.match(leads, /requireCustomerUser/);
  assert.match(leads, /isConsumerRole/);

  const tenantAuth = read("src/lib/tenancy/tenant-auth-boundary.ts");
  assert.doesNotMatch(tenantAuth, /TechnicalStaff/);
}

function main() {
  testRequireCustomerUserExcludesTechnicalStaff();
  testContactEndpointsDenyTechnicalStaff();
  testSessionKeepsTechnicalStaffAuthenticated();
  testConsumerPromptsSkipTechnicalStaff();
  testAnalyticsAndMarketingSkipTechnicalStaff();
  testTechnicianIdentityIsUnchanged();
  testOrdinaryCustomerAndAgentAuthRemain();
  console.log("technical-staff-isolation:selftest OK");
}

main();
