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
  advancedLeadEmailActivationEnabled,
  advancedLeadV2EnabledForAgent,
} from "../src/lib/agent/advanced-lead-flag";
import {
  LEAD_CONTACT_ATTESTATION,
  parseAdvancedLeadRequest,
  type AdvancedLeadRequest,
} from "../src/lib/agent/advanced-lead-request";
import {
  planAdvancedLeadWelcome,
  renderAdvancedLeadWelcomeEmail,
  runAdvancedLeadWelcome,
} from "../src/lib/agent/advanced-lead-welcome";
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

function testGlobalFlagDoesNotTreatEmptyAllowListAsEveryone() {
  const env = {
    ADVANCED_LEAD_V2: "1",
    ADVANCED_LEAD_V2_EMAIL_ACTIVATION: "1",
  } as NodeJS.ProcessEnv;
  assert.equal(advancedLeadV2EnabledForAgent("agent@houzzat.ca", env), false);
  assert.equal(advancedLeadV2EnabledForAgent("other@tenant.ca", env), false);
  assert.equal(advancedLeadEmailActivationEnabled(env), true);

  const oneAgent = {
    ...env,
    ADVANCED_LEAD_V2_AGENT_EMAILS: "agent@houzzat.ca",
  } as NodeJS.ProcessEnv;
  assert.equal(advancedLeadV2EnabledForAgent("agent@houzzat.ca", oneAgent), true);
  assert.equal(advancedLeadV2EnabledForAgent("other@tenant.ca", oneAgent), false);

  const everyone = {
    ...env,
    ADVANCED_LEAD_V2_AGENT_EMAILS: "*",
  } as NodeJS.ProcessEnv;
  assert.equal(advancedLeadV2EnabledForAgent("other@tenant.ca", everyone), true);
  assert.equal(advancedLeadV2EnabledForAgent("agent@houzzat.ca", everyone), true);
  assert.equal(advancedLeadV2EnabledForAgent("  ", everyone), false);
  assert.equal(
    advancedLeadV2EnabledForAgent("other@tenant.ca", {
      ADVANCED_LEAD_V2: "0",
      ADVANCED_LEAD_V2_AGENT_EMAILS: "*",
    } as NodeJS.ProcessEnv),
    false,
  );
  assert.equal(
    advancedLeadEmailActivationEnabled({
      ADVANCED_LEAD_V2: "1",
    } as NodeJS.ProcessEnv),
    false,
  );
}

const WELCOME_ACCESS_TOKEN = "a".repeat(64);

function welcomeInput(profiles: { buyer: boolean; seller: boolean }) {
  return {
    requested: true,
    email: "casey@example.com",
    name: "Casey Buyer",
    attestationConfirmed: true,
    profiles,
    suppressed: false as const,
    emailAlertsEnabled: true,
    alreadySent: false,
    businessName: "HIGH OCTANE Real Estate",
    accountUrl: `https://www.highoctaneniagara.ca/api/auth/email-access/start?next=%2Faccount&token=${WELCOME_ACCESS_TOKEN}`,
    chrome: {
      presentation: "high-octane" as const,
      brandLabel: "HIGH OCTANE Real Estate",
      brandWebsiteUrl: "https://www.highoctaneniagara.ca",
      agentSignatureText: "Alex Agent, HIGH OCTANE",
    },
  };
}

async function testWelcomeEmail() {
  const skipped = planAdvancedLeadWelcome({
    ...welcomeInput({ buyer: true, seller: false }),
    requested: false,
  });
  assert.equal(skipped.send, false);
  if (!skipped.send) assert.equal(skipped.reason, "not_requested");

  let calls = 0;
  const sent = await runAdvancedLeadWelcome(
    welcomeInput({ buyer: true, seller: false }),
    async (rendered) => {
      calls += 1;
      assert.equal(rendered.kind, "welcome");
      assert.equal(rendered.subject, "Welcome to HIGH OCTANE Real Estate");
      assert.equal(rendered.html.includes("https://houzzat.com"), false);
      assert.equal(rendered.text.includes("https://houzzat.com"), false);
      assert.match(
        rendered.html,
        /https:\/\/www\.highoctaneniagara\.ca\/api\/auth\/email-access\/start/,
      );
      assert.match(rendered.html, /next=%2Faccount/);
      assert.match(rendered.text, /buyer profile/);
      assert.equal(/password/i.test(rendered.text), false);
      assert.equal(/verified account/i.test(rendered.text), false);
      assert.match(rendered.text, /Alex Agent, HIGH OCTANE/);
      return { status: "sent" as const };
    },
  );
  assert.equal(sent, "sent");
  assert.equal(calls, 1);

  const seller = renderAdvancedLeadWelcomeEmail({
    ...welcomeInput({ buyer: false, seller: true }),
    accountUrl: `https://re-max-realty.houzzatpro.com/api/auth/email-access/start?next=%2Fowner&token=${WELCOME_ACCESS_TOKEN}`,
    businessName: "RE/MAX REALTY",
    chrome: { brandWebsiteUrl: "https://re-max-realty.houzzatpro.com" },
  });
  assert.match(seller.text, /seller profile/);
  assert.match(
    seller.html,
    /https:\/\/re-max-realty\.houzzatpro\.com\/api\/auth\/email-access\/start/,
  );
  assert.equal(seller.html.includes("https://houzzat.com"), false);

  const both = renderAdvancedLeadWelcomeEmail(
    welcomeInput({ buyer: true, seller: true }),
  );
  assert.match(both.text, /buyer and seller profiles/);

  const noSend = async (
    patch: Partial<ReturnType<typeof welcomeInput>>,
  ) => {
    let attempted = 0;
    const status = await runAdvancedLeadWelcome(
      { ...welcomeInput({ buyer: true, seller: false }), ...patch },
      async () => {
        attempted += 1;
        return { status: "sent" as const };
      },
    );
    assert.equal(attempted, 0);
    assert.equal(status, "skipped");
  };
  await noSend({ requested: false });
  await noSend({ suppressed: true });
  await noSend({ suppressed: "unknown" });
  await noSend({ emailAlertsEnabled: false });
  await noSend({ alreadySent: true });
  await noSend({ attestationConfirmed: false });
  await noSend({ email: "not-an-email" });

  const failed = await runAdvancedLeadWelcome(
    welcomeInput({ buyer: true, seller: false }),
    async () => {
      throw new Error("mailbox unavailable");
    },
  );
  assert.equal(failed, "failed");

  const queued = await runAdvancedLeadWelcome(
    welcomeInput({ buyer: false, seller: true }),
    async () => ({ status: "queued" as const }),
  );
  assert.equal(queued, "queued");

  const form = readFileSync("src/components/agent/AdvancedLeadForm.tsx", "utf8");
  const checkbox = form.indexOf("Send Welcome Email to this lead");
  const advanced = form.indexOf("Advanced Settings");
  assert.ok(checkbox > 0 && advanced > checkbox);
  assert.match(
    form,
    /const \[sendWelcomeEmail, setSendWelcomeEmail\] = useState\(false\)/,
  );

  const route = readFileSync("src/app/api/agent/leads/route.ts", "utf8");
  const createdAt = route.indexOf("createAdvancedManualLead");
  const welcomeAt = route.indexOf("sendAdvancedLeadWelcomeEmail({");
  assert.ok(createdAt > 0 && welcomeAt > createdAt);
  const duplicate = route.slice(route.lastIndexOf("if (isLeadAlreadyExistsError"));
  assert.equal(duplicate.includes("sendAdvancedLeadWelcomeEmail"), false);

  const sender = readFileSync(
    "src/lib/agent/advanced-lead-welcome-send.ts",
    "utf8",
  );
  assert.equal(sender.includes("scheduleCustomerIntroductionSms"), false);
  assert.equal(sender.includes("listing.create"), false);
  assert.equal(sender.split("sendAndLogClientEmail(").length, 2);
  const welcome = readFileSync("src/lib/agent/advanced-lead-welcome.ts", "utf8");
  assert.equal(welcome.includes("sms"), false);
}

async function main() {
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
  testGlobalFlagDoesNotTreatEmptyAllowListAsEveryone();
  await testWelcomeEmail();
  console.log("advanced-lead-create-ok");
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
