/**
 * Mobile lead creation checks that do not touch a database or send mail.
 * Successful creates go through the same Advanced Lead service as the website.
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { signupAccountFlags } from "../src/lib/agent/agent-customer-account";
import {
  planAdvancedLead,
  categoryConsentComplete,
  applyCategoryDelivery,
} from "../src/lib/agent/advanced-lead-plan";
import {
  LeadAlreadyExistsError,
  matchWorkspaceLeadDuplicates,
  workspaceLeadDuplicateUserWhere,
} from "../src/lib/agent/advanced-lead-duplicates";
import {
  LEAD_CONTACT_ATTESTATION,
  type AdvancedLeadRequest,
} from "../src/lib/agent/advanced-lead-request";
import type { AdvancedLeadCreateResult } from "../src/lib/agent/create-advanced-manual-lead";
import type { WelcomeEmailStatus } from "../src/lib/agent/advanced-lead-welcome";
import { InvalidContactPhoneError } from "../src/lib/sms/e164";
import { PublicLeadRoutingError } from "../src/lib/workspace-lead-desk";
import {
  handleMobileAdvancedLeadCreate,
  type MobileLeadHttpResult,
} from "../src/lib/mobile/v2/create-manual-lead";
import type { MobileWorkspaceAccessOk } from "../src/lib/mobile/v2/workspace-access";

const now = new Date("2026-12-04T15:00:00.000Z");
const enabled = {
  ADVANCED_LEAD_V2: "1",
  ADVANCED_LEAD_V2_AGENT_EMAILS: "*",
  ADVANCED_LEAD_V2_EMAIL_ACTIVATION: "1",
} as NodeJS.ProcessEnv;

function attestation() {
  return { confirmed: true as const, statement: LEAD_CONTACT_ATTESTATION };
}

function body(
  patch: Partial<AdvancedLeadRequest> = {},
): AdvancedLeadRequest {
  return {
    name: "Casey Buyer",
    email: "casey@example.com",
    attestation: attestation(),
    profiles: { buyer: true, seller: false },
    ...patch,
  };
}

function access(
  role: MobileWorkspaceAccessOk["role"] = "AGENT",
  workspaceId = "ws-a",
): MobileWorkspaceAccessOk {
  return { ok: true, userId: "agent-a", workspaceId, role };
}

function created(
  profiles: { buyer: boolean; seller: boolean },
): AdvancedLeadCreateResult {
  return {
    leadId: "lead-1",
    customerId: "customer-1",
    created: true,
    profiles,
    savedSearch: "skipped",
    areaWatch: "skipped",
    email: { buyerDigest: false, sellerReport: false },
  };
}

function customer() {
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

type Recorded = {
  events: string[];
  workspaces: string[];
  requests: AdvancedLeadRequest[];
  welcomeRequested: boolean[];
};

async function run(input: {
  access?: MobileWorkspaceAccessOk | {
    ok: false;
    status: number;
    code: string;
    message: string;
  };
  agentEmail?: string | null;
  agentDisabled?: boolean;
  body?: unknown;
  env?: NodeJS.ProcessEnv;
  organizationId?: string;
  organizationError?: PublicLeadRoutingError;
  createError?: unknown;
  welcome?: WelcomeEmailStatus | Error;
}): Promise<{ result: MobileLeadHttpResult; recorded: Recorded }> {
  const recorded: Recorded = {
    events: [],
    workspaces: [],
    requests: [],
    welcomeRequested: [],
  };
  const result = await handleMobileAdvancedLeadCreate({
    access: input.access ?? access(),
    agentEmail: input.agentEmail === undefined ? "agent@houzzat.ca" : input.agentEmail,
    agentDisabled: input.agentDisabled === true,
    body: input.body === undefined ? body() : input.body,
    env: input.env ?? enabled,
    resolveOrganizationId: async (workspaceId) => {
      assert.equal(workspaceId, (input.access ?? access()).ok
        ? (input.access ?? access()).workspaceId
        : workspaceId);
      if (input.organizationError) throw input.organizationError;
      return input.organizationId ?? "org-1";
    },
    createLead: async (createInput) => {
      recorded.events.push("create");
      recorded.workspaces.push(createInput.workspaceId);
      recorded.requests.push(createInput.request);
      assert.equal(createInput.agentId, "agent-a");
      assert.equal(createInput.organizationId, input.organizationId ?? "org-1");
      if (input.createError) throw input.createError;
      const profiles = createInput.request.profiles ?? { buyer: true, seller: false };
      return created(profiles);
    },
    sendWelcome: async (welcomeInput) => {
      recorded.events.push("welcome");
      recorded.welcomeRequested.push(welcomeInput.requested);
      assert.equal(welcomeInput.workspaceId, recorded.workspaces.at(-1));
      assert.equal(welcomeInput.leadId, "lead-1");
      if (input.welcome instanceof Error) throw input.welcome;
      return input.welcome ?? "skipped";
    },
  });
  return { result, recorded };
}

function assertOk(result: MobileLeadHttpResult) {
  assert.equal(result.status, 200);
  assert.equal(result.body.ok, true);
  if (!result.body.ok) return result.body;
  return result.body;
}

async function testProfilesPassThroughTheProductionRequest() {
  const buyer = await run({ body: body() });
  const buyerBody = assertOk(buyer.result);
  assert.equal(buyerBody.leadId, "lead-1");
  assert.equal(buyerBody.message, "Lead created.");
  assert.deepEqual(buyer.recorded.requests[0]?.profiles, { buyer: true, seller: false });
  assert.equal(buyer.recorded.workspaces[0], "ws-a");
  assert.deepEqual(buyer.recorded.events, ["create", "welcome"]);
  assert.deepEqual(buyer.recorded.welcomeRequested, [false]);
  assert.equal(buyerBody.welcomeEmail, "skipped");

  const sellerRequest = body({
    profiles: { buyer: false, seller: true },
    sellerProperty: { address: "161 Eden Oak Trail", weeklyReports: true },
  });
  const seller = await run({ body: sellerRequest });
  assert.deepEqual(seller.recorded.requests[0]?.sellerProperty, {
    address: "161 Eden Oak Trail",
    weeklyReports: true,
  });

  const both = await run({
    body: body({
      profiles: { buyer: true, seller: true },
      buyerSearch: { cities: ["Kitchener"], minPrice: 400000, maxPrice: 700000, alerts: true },
      sellerProperty: { address: "1 Main Street", weeklyReports: true },
      consent: {
        basis: "express",
        method: "written",
        obtainedAt: "2026-12-01",
        scope: ["buyer_digest", "seller_report"],
        authorizedChannels: ["email"],
        expressObtainedBy: "Agent",
        disclosuresConfirmed: true,
      },
      sendWelcomeEmail: true,
    }),
    welcome: "sent",
  });
  const bothBody = assertOk(both.result);
  assert.equal(bothBody.welcomeEmail, "sent");
  assert.deepEqual(both.recorded.welcomeRequested, [true]);
  assert.equal(both.recorded.requests[0]?.buyerSearch?.cities?.[0], "Kitchener");
  assert.equal(both.recorded.requests[0]?.consent?.basis, "express");

  const implied = await run({
    body: body({
      buyerSearch: { cities: ["Waterloo"], alerts: true },
      consent: {
        basis: "implied",
        scope: ["buyer_digest"],
        authorizedChannels: ["email"],
        impliedRelationship: "inquiry",
        effectiveFrom: "2026-11-01",
        expiresAt: "2027-01-01",
      },
    }),
  });
  assert.equal(implied.recorded.requests[0]?.consent?.basis, "implied");
}

function testPlanningKeepsConsentAndSuppression() {
  const buyerPlan = planAdvancedLead(body(), customer(), now);
  assert.equal(buyerPlan.flags.isBuyer, true);
  assert.equal(buyerPlan.flags.isSeller, false);
  assert.equal(buyerPlan.email.sms, false);

  const sellerPlan = planAdvancedLead(
    body({
      profiles: { buyer: false, seller: true },
      sellerProperty: { address: "161 Eden Oak Trail", weeklyReports: false },
    }),
    customer(),
    now,
  );
  assert.deepEqual(
    {
      role: sellerPlan.flags.role,
      isBuyer: sellerPlan.flags.isBuyer,
      isSeller: sellerPlan.flags.isSeller,
      activeMode: sellerPlan.flags.activeMode,
    },
    signupAccountFlags("seller"),
  );
  assert.equal(sellerPlan.email.sms, false);
  assert.equal(sellerPlan.account.createsListing, false);

  const bothPlan = planAdvancedLead(
    body({
      profiles: { buyer: true, seller: true },
      buyerSearch: { cities: ["Kitchener"], alerts: true },
      sellerProperty: { address: "161 Eden Oak Trail", weeklyReports: true },
      consent: {
        basis: "express",
        method: "written",
        obtainedAt: "2026-12-01",
        scope: ["buyer_digest", "seller_report"],
        authorizedChannels: ["email"],
        expressObtainedBy: "Agent",
        disclosuresConfirmed: true,
      },
    }),
    customer(),
    now,
  );
  assert.equal(bothPlan.lead.isBuyer, true);
  assert.equal(bothPlan.lead.isSeller, true);
  assert.equal(bothPlan.email.savedSearchEmailAlerts, true);
  assert.equal(bothPlan.email.sellerNeighbourhoodEmail, true);
  assert.equal(bothPlan.email.sms, false);

  const implied = planAdvancedLead(
    body({
      buyerSearch: { cities: ["Kitchener"], alerts: true },
      consent: {
        basis: "implied",
        scope: ["buyer_digest"],
        authorizedChannels: ["email"],
        impliedRelationship: "inquiry",
        effectiveFrom: "2026-11-01",
        expiresAt: "2027-01-01",
      },
    }),
    customer(),
    now,
  );
  assert.equal(implied.setCaslConsentAt, false);
  assert.equal(implied.writeConsentEvent, true);
  assert.equal(
    categoryConsentComplete(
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
    ),
    false,
  );

  const optedOut = planAdvancedLead(
    body({
      buyerSearch: { alerts: true },
      sellerProperty: { address: "1 Main", weeklyReports: true },
      profiles: { buyer: true, seller: true },
      consent: {
        basis: "express",
        method: "written",
        obtainedAt: "2026-12-01",
        scope: ["buyer_digest", "seller_report"],
        authorizedChannels: ["email"],
        expressObtainedBy: "Agent",
        disclosuresConfirmed: true,
      },
    }),
    { ...customer(), emailAlertsEnabled: false },
    now,
  );
  assert.equal(optedOut.email.emailAlertsEnabledWrite, "keep_false");
  assert.equal(optedOut.email.savedSearchEmailAlerts, false);
  assert.equal(optedOut.email.sellerNeighbourhoodEmail, false);

  const suppressed = planAdvancedLead(
    body({
      buyerSearch: { alerts: true },
      consent: {
        basis: "express",
        method: "electronic",
        obtainedAt: "2026-12-01",
        scope: ["buyer_digest"],
        authorizedChannels: ["email"],
        expressObtainedBy: "Agent",
        disclosuresConfirmed: true,
      },
    }),
    { ...customer(), emailSuppressed: true },
    now,
  );
  assert.equal(suppressed.email.savedSearchEmailAlerts, false);
  assert.equal(applyCategoryDelivery(false, "allow"), "skip");
}

async function testDuplicatesStayInsideTheTenant() {
  const email = await run({
    createError: new LeadAlreadyExistsError([
      {
        field: "email",
        leadId: "mine",
        assignedAgentId: "agent-a",
      },
      {
        field: "email",
        leadId: "theirs",
        assignedAgentId: "agent-b",
      },
    ]),
  });
  assert.equal(email.result.status, 409);
  assert.equal(email.result.body.ok, false);
  if (!email.result.body.ok) {
    assert.equal(email.result.body.code, "LEAD_ALREADY_EXISTS");
    assert.match(email.result.body.message, /already exists/);
    assert.deepEqual(email.result.body.matches, [
      { field: "email", leadId: "mine" },
      { field: "email" },
    ]);
  }
  assert.deepEqual(email.recorded.events, ["create"]);

  const phone = await run({
    access: access("AGENT"),
    createError: new LeadAlreadyExistsError([
      {
        field: "phone",
        leadId: "pond",
        assignedAgentId: null,
      },
      {
        field: "phone",
        leadId: "hidden",
        assignedAgentId: "agent-b",
      },
    ]),
  });
  assert.equal(phone.result.status, 409);
  assert.equal(phone.result.body.ok, false);
  if (!phone.result.body.ok) {
    assert.deepEqual(phone.result.body.matches, [
      { field: "phone", leadId: "pond" },
      { field: "phone" },
    ]);
  }

  const owner = await run({
    access: access("OWNER"),
    createError: new LeadAlreadyExistsError([
      {
        field: "phone",
        leadId: "hidden-from-agent",
        assignedAgentId: "agent-b",
      },
    ]),
  });
  assert.equal(owner.result.status, 409);
  assert.equal(owner.result.body.ok, false);
  if (!owner.result.body.ok) {
    assert.deepEqual(owner.result.body.matches, [
      { field: "phone", leadId: "hidden-from-agent" },
    ]);
  }

  const whereA = workspaceLeadDuplicateUserWhere("ws-a", "casey@example.com", "+15195550100");
  const whereB = workspaceLeadDuplicateUserWhere("ws-b", "casey@example.com", "+15195550100");
  assert.equal(whereA.workspaceId, "ws-a");
  assert.equal(whereB.workspaceId, "ws-b");
  assert.notDeepEqual(whereA, whereB);
  const foreign = matchWorkspaceLeadDuplicates({
    email: "casey@example.com",
    phoneE164: "+15195550100",
    rows: [],
  });
  assert.deepEqual(foreign, []);

  const otherTenant = await run({
    access: access("AGENT", "ws-b"),
    body: body({ email: "casey@example.com", phone: "519-555-0100" }),
  });
  assert.equal(otherTenant.result.status, 200);
  assert.deepEqual(otherTenant.recorded.workspaces, ["ws-b"]);
}

async function testWelcomeAndRejection() {
  const missing = await run({
    body: { name: "Casey", email: "casey@example.com" },
  });
  assert.equal(missing.result.status, 400);
  assert.equal(missing.result.body.ok, false);
  if (!missing.result.body.ok) {
    assert.match(missing.result.body.message, /permission/);
  }
  assert.deepEqual(missing.recorded.events, []);

  const spoof = await run({
    body: { ...body(), workspaceId: "other-tenant" },
  });
  assert.equal(spoof.result.status, 400);
  assert.deepEqual(spoof.recorded.events, []);

  const unauthorized = await run({
    access: {
      ok: false,
      status: 401,
      code: "AUTH_REQUIRED",
      message: "Sign in required",
    },
    body: body({ sendWelcomeEmail: true }),
  });
  assert.equal(unauthorized.result.status, 401);
  assert.deepEqual(unauthorized.recorded.events, []);

  const disabled = await run({ agentDisabled: true, body: body({ sendWelcomeEmail: true }) });
  assert.equal(disabled.result.status, 403);
  assert.deepEqual(disabled.recorded.events, []);

  const flaggedOff = await run({
    env: { ADVANCED_LEAD_V2: "1", ADVANCED_LEAD_V2_AGENT_EMAILS: "" } as NodeJS.ProcessEnv,
    body: body({ sendWelcomeEmail: true }),
  });
  assert.equal(flaggedOff.result.status, 404);
  assert.deepEqual(flaggedOff.recorded.events, []);

  const desk = await run({
    organizationError: new PublicLeadRoutingError(
      "lead_desk_not_configured",
      "missing",
    ),
  });
  assert.equal(desk.result.status, 503);
  assert.deepEqual(desk.recorded.events, []);

  const badPhone = await run({
    body: body({ sendWelcomeEmail: true }),
    createError: new InvalidContactPhoneError("Enter a valid mobile number."),
  });
  assert.equal(badPhone.result.status, 400);
  assert.deepEqual(badPhone.recorded.events, ["create"]);

  const failed = await run({
    body: body({ sendWelcomeEmail: true }),
    welcome: new Error("mailbox unavailable"),
  });
  const failedBody = assertOk(failed.result);
  assert.equal(failedBody.leadId, "lead-1");
  assert.equal(failedBody.welcomeEmail, "failed");
  assert.deepEqual(failed.recorded.welcomeRequested, [true]);

  const queued = await run({
    body: body({ sendWelcomeEmail: true }),
    welcome: "queued",
  });
  const queuedBody = assertOk(queued.result);
  assert.equal(queuedBody.welcomeEmail, "queued");
}

function testSourcesUseTheProductionService() {
  const route = readFileSync("src/app/api/mobile/v2/leads/route.ts", "utf8");
  const handler = readFileSync("src/lib/mobile/v2/create-manual-lead.ts", "utf8");
  const sender = readFileSync("src/lib/agent/advanced-lead-welcome-send.ts", "utf8");
  assert.equal(route.includes("export async function GET"), true);
  assert.equal(route.includes("export async function POST"), true);
  assert.equal(route.includes("createLead: createAdvancedManualLead"), true);
  assert.equal(route.includes("sendWelcome: sendAdvancedLeadWelcomeEmail"), true);
  assert.equal(route.includes("prisma.lead.create"), false);
  assert.equal(route.includes("scheduleCustomerIntroductionSms"), false);
  assert.equal(handler.includes("prisma.lead.create"), false);
  assert.equal(handler.includes("scheduleCustomerIntroductionSms"), false);
  assert.equal(handler.includes("lead.delete"), false);
  const duplicate = handler.slice(handler.indexOf("if (isLeadAlreadyExistsError"));
  assert.equal(duplicate.includes("sendWelcome"), false);
  const welcomeAt = handler.indexOf("input.sendWelcome");
  const createAt = handler.indexOf("input.createLead");
  assert.ok(createAt > 0 && welcomeAt > createAt);
  assert.equal(sender.includes("kind: \"welcome\""), true);
  assert.equal(sender.includes("scheduleCustomerIntroductionSms"), false);
  assert.equal(sender.includes("if (!input.requested) return \"skipped\""), true);
}

async function main() {
  await testProfilesPassThroughTheProductionRequest();
  testPlanningKeepsConsentAndSuppression();
  await testDuplicatesStayInsideTheTenant();
  await testWelcomeAndRejection();
  testSourcesUseTheProductionService();
  console.log("mobile-lead-create-ok");
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
