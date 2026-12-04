/**
 * Advanced lead creation checks that do not touch a database or send mail.
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { signupAccountFlags } from "../src/lib/agent/agent-customer-account";
import {
  applyCategoryDelivery,
  categoryConsentComplete,
  planAdvancedLead,
  AGENT_CATEGORY_DENY_SOURCE,
} from "../src/lib/agent/advanced-lead-plan";
import {
  advisoryLockKeys,
  matchWorkspaceLeadDuplicates,
  visibleDuplicateMatches,
  workspaceLeadDuplicateUserWhere,
} from "../src/lib/agent/advanced-lead-duplicates";
import {
  LEAD_CONTACT_ATTESTATION,
  parseAdvancedLeadRequest,
  type AdvancedLeadRequest,
} from "../src/lib/agent/advanced-lead-request";
import { latestConsentAllowsDelivery } from "../src/lib/communications/implied-consent-delivery";
import { detectClientWorkspaceOverride } from "../src/lib/tenancy/public-lead-workspace";

const now = new Date("2026-12-04T15:00:00.000Z");

function baseRequest(): AdvancedLeadRequest {
  return {
    name: "Casey Buyer",
    email: "casey@example.com",
    attestation: { confirmed: true, statement: LEAD_CONTACT_ATTESTATION },
    profiles: { buyer: true, seller: false },
  };
}

function expressConsent(scope: ("buyer_digest" | "seller_report")[]) {
  return {
    basis: "express" as const,
    method: "written" as const,
    obtainedAt: "2026-12-01",
    scope,
    authorizedChannels: ["email" as const],
    expressObtainedBy: "Agent",
    disclosuresConfirmed: true,
  };
}

function newCustomer() {
  return {
    isNew: true,
    isBuyer: false,
    isSeller: false,
    emailAlertsEnabled: true,
    emailSuppressed: false,
    smsSuppressed: false,
    caslConsentAt: null,
  };
}

function testParserRequiresAttestation() {
  const missing = parseAdvancedLeadRequest({
    name: "Casey",
    email: "casey@example.com",
  });
  assert.equal(missing.ok, false);
  const wrong = parseAdvancedLeadRequest({
    ...baseRequest(),
    attestation: { confirmed: true, statement: "I agree" },
  });
  assert.equal(wrong.ok, false);
  const ok = parseAdvancedLeadRequest(baseRequest());
  assert.equal(ok.ok, true);
}

function testWorkspaceFieldRejected() {
  const rejected = detectClientWorkspaceOverride({
    name: "A",
    workspaceId: "other",
  });
  assert.equal(rejected?.rejected, true);
  assert.deepEqual(rejected?.keys, ["workspaceId"]);
}

function testSellerMatchesSignupWithoutListing() {
  const plan = planAdvancedLead(
    {
      ...baseRequest(),
      profiles: { buyer: false, seller: true },
      sellerProperty: { address: "161 Eden Oak Trail", weeklyReports: false },
    },
    newCustomer(),
    now,
  );
  assert.deepEqual(
    { role: plan.flags.role, isBuyer: plan.flags.isBuyer, isSeller: plan.flags.isSeller, activeMode: plan.flags.activeMode },
    signupAccountFlags("seller"),
  );
  assert.equal(plan.lead.isSeller, true);
  assert.equal(plan.lead.intent, "SELLER");
  assert.equal(plan.account.createsListing, false);
  assert.equal(plan.account.setsPassword, false);
  assert.equal(plan.account.marksEmailVerified, false);
  assert.equal(plan.account.marksPhoneVerified, false);
  assert.equal(plan.setCaslConsentAt, false);
  assert.equal(plan.sellerReportWrite, "deny");
  assert.equal(plan.email.sms, false);
  assert.equal(plan.email.marketingEmail, false);
}

function testBothProfilesAndExpressMail() {
  const plan = planAdvancedLead(
    {
      ...baseRequest(),
      profiles: { buyer: true, seller: true },
      buyerSearch: { cities: ["Kitchener"], alerts: true },
      sellerProperty: { address: "161 Eden Oak Trail", weeklyReports: true },
      consent: expressConsent(["buyer_digest", "seller_report"]),
    },
    newCustomer(),
    now,
  );
  assert.equal(plan.flags.isBuyer, true);
  assert.equal(plan.flags.isSeller, true);
  assert.equal(plan.lead.isBuyer, true);
  assert.equal(plan.lead.isSeller, true);
  assert.equal(plan.lead.intent, "SELLER");
  assert.equal(plan.setCaslConsentAt, true);
  assert.equal(plan.email.savedSearchEmailAlerts, true);
  assert.equal(plan.email.sellerNeighbourhoodEmail, true);
  assert.equal(plan.buyerDigestWrite, "allow");
  assert.equal(plan.sellerReportWrite, "allow");
  assert.equal(plan.savedSearch, true);
}

function testImpliedDoesNotBecomeExpress() {
  const future = planAdvancedLead(
    {
      ...baseRequest(),
      buyerSearch: { cities: ["Kitchener"], alerts: true },
      consent: {
        basis: "implied",
        scope: ["buyer_digest"],
        authorizedChannels: ["email"],
        impliedRelationship: "inquiry",
        effectiveFrom: "2026-11-01",
        expiresAt: "2027-01-01",
      },
    },
    newCustomer(),
    now,
  );
  assert.equal(future.setCaslConsentAt, false);
  assert.equal(future.writeConsentEvent, true);
  assert.equal(future.email.savedSearchEmailAlerts, true);

  const expired = categoryConsentComplete(
    {
      basis: "implied",
      scope: ["buyer_digest"],
      authorizedChannels: ["email"],
      impliedRelationship: "inquiry",
      effectiveFrom: "2024-01-01",
      expiresAt: "2024-06-01",
    },
    "buyer_digest",
    now,
  );
  assert.equal(expired, false);
  assert.equal(
    latestConsentAllowsDelivery(
      { basis: "IMPLIED", expiresAt: new Date("2024-06-01T00:00:00.000Z") },
      now,
    ),
    false,
  );
  assert.equal(latestConsentAllowsDelivery(null, now), true);
  assert.equal(
    latestConsentAllowsDelivery({ basis: "EXPRESS", expiresAt: null }, now),
    true,
  );
}

function testOptOutAndSuppressionStayOff() {
  const optedOut = planAdvancedLead(
    {
      ...baseRequest(),
      profiles: { buyer: true, seller: true },
      buyerSearch: { alerts: true },
      sellerProperty: { address: "1 Main", weeklyReports: true },
      consent: expressConsent(["buyer_digest", "seller_report"]),
    },
    { ...newCustomer(), emailAlertsEnabled: false },
    now,
  );
  assert.equal(optedOut.email.emailAlertsEnabledWrite, "keep_false");
  assert.equal(optedOut.setCaslConsentAt, false);
  assert.equal(optedOut.email.savedSearchEmailAlerts, false);
  assert.equal(optedOut.email.sellerNeighbourhoodEmail, false);

  const suppressed = planAdvancedLead(
    {
      ...baseRequest(),
      buyerSearch: { alerts: true },
      consent: expressConsent(["buyer_digest"]),
    },
    { ...newCustomer(), emailSuppressed: true },
    now,
  );
  assert.equal(suppressed.email.savedSearchEmailAlerts, false);
  assert.equal(suppressed.setCaslConsentAt, false);
  assert.equal(applyCategoryDelivery(false, "allow"), "skip");
  assert.equal(applyCategoryDelivery(true, "deny"), "skip");
  assert.notEqual(AGENT_CATEGORY_DENY_SOURCE, "GLOBAL_UNSUBSCRIBE");
}

function testDuplicatesStayInWorkspace() {
  const where = workspaceLeadDuplicateUserWhere("ws-a", "casey@example.com", "+15195550100");
  assert.equal(where.workspaceId, "ws-a");
  assert.deepEqual(where.leads, { some: { workspaceId: "ws-a" } });
  const matches = matchWorkspaceLeadDuplicates({
    email: "casey@example.com",
    phoneE164: "+15195550100",
    rows: [
      {
        leadId: "lead-email",
        assignedAgentId: "agent-a",
        email: "casey@example.com",
        phoneE164: null,
      },
      {
        leadId: "lead-phone",
        assignedAgentId: "agent-b",
        email: "other@example.com",
        phoneE164: "+15195550100",
      },
    ],
  });
  assert.equal(matches.length, 2);
  const visible = visibleDuplicateMatches(
    matches,
    (match) => match.assignedAgentId === "agent-a",
  );
  assert.deepEqual(visible, [
    { field: "email", leadId: "lead-email" },
    { field: "phone" },
  ]);
  const keys = advisoryLockKeys("ws-a", "casey@example.com", "+15195550100");
  assert.deepEqual(keys, keys.slice().sort());
  assert.ok(keys.every((key) => key.startsWith("ws-a:")));
}

function testBuyerOnlyKeepsExistingSeller() {
  const plan = planAdvancedLead(
    baseRequest(),
    {
      ...newCustomer(),
      isNew: false,
      isBuyer: true,
      isSeller: true,
    },
    now,
  );
  assert.equal(plan.flags.isSeller, true);
  assert.equal(plan.account.setUserIsSeller, false);
  assert.equal(plan.account.activeMode, "leave");
  assert.equal(plan.sellerReportWrite, "leave");
}

function testSourcesDoNotPublishOrImpersonate() {
  const advanced = readFileSync(
    "src/lib/agent/create-advanced-manual-lead.ts",
    "utf8",
  );
  assert.equal(advanced.includes("listing.create"), false);
  assert.equal(advanced.includes("scheduleCustomerIntroductionSms"), false);
  assert.equal(advanced.includes("emailVerified"), false);
  assert.equal(advanced.includes("password:"), false);
  const importer = readFileSync("src/app/api/agent/leads/import/route.ts", "utf8");
  assert.equal(importer.includes("createManualLead"), true);
  assert.equal(importer.includes("createAdvancedManualLead"), false);
  const signup = readFileSync("src/app/api/auth/sign-up/route.ts", "utf8");
  assert.equal(signup.includes("listing.create"), false);
  const owner = readFileSync("src/app/api/owner/listings/route.ts", "utf8");
  const createAt = owner.indexOf("listing.create");
  const gateAt = owner.indexOf("requireOwnerUser");
  assert.ok(gateAt >= 0 && createAt > gateAt);
}

function testEmailActivationStaysOffUntilEnabled() {
  const previous = process.env.ADVANCED_LEAD_V2_EMAIL_ACTIVATION;
  delete process.env.ADVANCED_LEAD_V2_EMAIL_ACTIVATION;
  try {
    const parsed = parseAdvancedLeadRequest({
      ...baseRequest(),
      buyerSearch: { alerts: true },
      consent: expressConsent(["buyer_digest"]),
    });
    assert.equal(parsed.ok, true);
    if (!parsed.ok) return;
    const plan = planAdvancedLead(
      parsed.value,
      newCustomer(),
      now,
    );
    assert.equal(plan.setCaslConsentAt, false);
    assert.equal(plan.buyerDigestWrite, "deny");
  } finally {
    if (previous === undefined) delete process.env.ADVANCED_LEAD_V2_EMAIL_ACTIVATION;
    else process.env.ADVANCED_LEAD_V2_EMAIL_ACTIVATION = previous;
  }
}

function main() {
  process.env.ADVANCED_LEAD_V2 = "1";
  process.env.ADVANCED_LEAD_V2_EMAIL_ACTIVATION = "1";
  testParserRequiresAttestation();
  testWorkspaceFieldRejected();
  testSellerMatchesSignupWithoutListing();
  testBothProfilesAndExpressMail();
  testImpliedDoesNotBecomeExpress();
  testOptOutAndSuppressionStayOff();
  testEmailActivationStaysOffUntilEnabled();
  testDuplicatesStayInWorkspace();
  testBuyerOnlyKeepsExistingSeller();
  testSourcesDoNotPublishOrImpersonate();
  console.log("advanced-lead-create-ok");
}

main();
