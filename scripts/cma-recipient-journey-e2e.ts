/**
 * Recipient journey against an isolated local database.
 * Refuses any host other than 127.0.0.1 and the disposable houzzat_cma_e2e database.
 */

import assert from "node:assert/strict";

const databaseUrl = process.env.CMA_E2E_DATABASE_URL ?? "";
const parsed = new URL(databaseUrl);
if (
  parsed.hostname !== "127.0.0.1" ||
  !parsed.pathname.endsWith("/houzzat_cma_e2e")
) {
  throw new Error("Refusing to run outside the local houzzat_cma_e2e database.");
}
process.env.DATABASE_URL = databaseUrl;
process.env.DIRECT_URL = databaseUrl;
delete process.env.VERCEL_ENV;
delete process.env.STAGING_DATABASE_BRANCH_ID;
delete process.env.STAGING_DATABASE_HOST;

async function loadModules() {
  const [{ Prisma }, prismaMod, draftMod, subjectMod, engineMod, invitationMod, grantMod, schemaMod, emailMod, presentationMod, printMod, brandMod, emailAccessMod, callbackMod, identityMod, vowMod] = await Promise.all([
    import("@prisma/client"),
    import("../src/lib/prisma.ts"),
    import("../src/lib/cma/studio-draft.ts"),
    import("../src/lib/cma/studio-subject.ts"),
    import("../src/lib/cma/engine.ts"),
    import("../src/lib/cma/issue-invitation.ts"),
    import("../src/lib/cma/share-grant.ts"),
    import("../src/lib/cma/schema.ts"),
    import("../src/lib/email/templates.ts"),
    import("../src/lib/cma/presentation.ts"),
    import("../src/lib/cma/print-html.ts"),
    import("../src/lib/tenancy/legacy-houzzat-brand.ts"),
    import("../src/lib/auth/email-access-policy.ts"),
    import("../src/lib/auth/safe-callback-url.ts"),
    import("../src/lib/auth/workspace-identity.ts"),
    import("../src/lib/vow.ts"),
  ]);
  return {
    Prisma,
    prisma: prismaMod.prisma,
    saveStudioDraft: draftMod.saveStudioDraft,
    buildStudioSubject: subjectMod.buildStudioSubject,
    findAdvancedComps: engineMod.findAdvancedComps,
    analyzeSelectedComps: engineMod.analyzeSelectedComps,
    deliverCmaInvitation: invitationMod.deliverCmaInvitation,
    issueCmaInvitation: invitationMod.issueCmaInvitation,
    markAuthorizedCmaView: invitationMod.markAuthorizedCmaView,
    recordCmaCreated: invitationMod.recordCmaCreated,
    applyAgentSnapshotEdit: grantMod.applyAgentSnapshotEdit,
    evaluateCmaRecipientAccess: grantMod.evaluateCmaRecipientAccess,
    readShareGrant: grantMod.readShareGrant,
    retainServerShareState: grantMod.retainServerShareState,
    parseSubjectSnapshot: schemaMod.parseSubjectSnapshot,
    renderCmaEmail: emailMod.renderCmaEmail,
    buildCmaPresentationDto: presentationMod.buildCmaPresentationDto,
    renderCmaPrintHtml: printMod.renderCmaPrintHtml,
    buildLegacyHouzzatBrand: brandMod.buildLegacyHouzzatBrand,
    decideEmailAccessRequest: emailAccessMod.decideEmailAccessRequest,
    safeInternalCallbackUrl: callbackMod.safeInternalCallbackUrl,
    findTenantUserIdByEmail: identityMod.findTenantUserIdByEmail,
    VOW_VERSION: vowMod.VOW_VERSION,
  };
}

const stamp = Date.now().toString(36);
const ids: {
  orgId?: string;
  workspaceId?: string;
  otherWorkspaceId?: string;
  userIds: string[];
  leadIds: string[];
  reportIds: string[];
  mls: string[];
} = { userIds: [], leadIds: [], reportIds: [], mls: [] };

let cleanupPrisma: {
  leadActivity: { deleteMany: (args: unknown) => Promise<unknown> };
  cmaReport: { deleteMany: (args: unknown) => Promise<unknown> };
  lead: { deleteMany: (args: unknown) => Promise<unknown> };
  listing: { deleteMany: (args: unknown) => Promise<unknown> };
  user: { deleteMany: (args: unknown) => Promise<unknown> };
  workspace: { delete: (args: unknown) => Promise<unknown> };
  organization: { delete: (args: unknown) => Promise<unknown> };
  $disconnect: () => Promise<unknown>;
} | null = null;

function subjectInput(
  buildStudioSubject: (input: {
    origin: "MANUAL" | "MLS";
    mlsNumber: string | null;
    addressLine: string;
    city: string;
    propertyType: string;
    beds: number;
    baths: number;
    lat: number;
    lng: number;
  }) => { ok: boolean; subject?: unknown; message?: string },
  origin: "MANUAL" | "MLS",
  mlsNumber: string | null,
) {
  return buildStudioSubject({
    origin,
    mlsNumber,
    addressLine: "18 Example Crescent",
    city: "Toronto",
    propertyType: "DETACHED",
    beds: 3,
    baths: 2,
    lat: 43.7,
    lng: -79.4,
  });
}

async function main() {
  const loaded = await loadModules();
  cleanupPrisma = loaded.prisma;
  const {
    Prisma,
    prisma,
    saveStudioDraft,
    buildStudioSubject,
    findAdvancedComps,
    analyzeSelectedComps,
    deliverCmaInvitation,
    issueCmaInvitation,
    markAuthorizedCmaView,
    recordCmaCreated,
    applyAgentSnapshotEdit,
    evaluateCmaRecipientAccess,
    readShareGrant,
    retainServerShareState,
    parseSubjectSnapshot,
    renderCmaEmail,
    buildCmaPresentationDto,
    renderCmaPrintHtml,
    buildLegacyHouzzatBrand,
    decideEmailAccessRequest,
    safeInternalCallbackUrl,
    findTenantUserIdByEmail,
    VOW_VERSION,
  } = loaded;
  const org = await prisma.organization.create({
    data: { name: `CMA e2e ${stamp}`, slug: `cma-e2e-${stamp}` },
  });
  ids.orgId = org.id;
  const workspace = await prisma.workspace.create({
    data: { name: `CMA e2e ${stamp}`, slug: `cma-e2e-${stamp}` },
  });
  ids.workspaceId = workspace.id;
  const otherWorkspace = await prisma.workspace.create({
    data: { name: `CMA e2e other ${stamp}`, slug: `cma-e2e-other-${stamp}` },
  });
  ids.otherWorkspaceId = otherWorkspace.id;

  const agent = await prisma.user.create({
    data: {
      email: `agent-${stamp}@example.invalid`,
      name: "E2E Agent",
      role: "AGENT",
      workspaceId: workspace.id,
    },
  });
  const buyer = await prisma.user.create({
    data: {
      email: `buyer-${stamp}@example.invalid`,
      name: "E2E Buyer",
      role: "BUYER",
      workspaceId: workspace.id,
      phoneE164: "+14165550100",
      password: null,
      emailVerified: null,
      vowAcceptedAt: null,
      vowVersion: null,
    },
  });
  const forwarded = await prisma.user.create({
    data: {
      email: `forwarded-${stamp}@example.invalid`,
      name: "Forwarded Buyer",
      role: "BUYER",
      workspaceId: workspace.id,
      emailVerified: new Date(),
      vowAcceptedAt: new Date(),
      vowVersion: VOW_VERSION,
    },
  });
  const otherTenant = await prisma.user.create({
    data: {
      email: `buyer-${stamp}@example.invalid`,
      name: "Other Tenant",
      role: "BUYER",
      workspaceId: otherWorkspace.id,
      emailVerified: new Date(),
      vowAcceptedAt: new Date(),
      vowVersion: VOW_VERSION,
    },
  });
  ids.userIds.push(agent.id, buyer.id, forwarded.id, otherTenant.id);

  const manualSubject = subjectInput(buildStudioSubject, "MANUAL", null);
  assert.equal(manualSubject.ok, true);
  if (!manualSubject.ok) return;
  const manual = await saveStudioDraft({
    workspaceId: workspace.id,
    agentId: agent.id,
    leadId: null,
    recipientName: "Alex Client",
    subject: manualSubject.subject,
  });
  ids.reportIds.push(manual.id);
  assert.equal(manual.leadId, null);
  assert.equal(parseSubjectSnapshot(manual.subjectSnapshot)?.shareGrant, undefined);
  assert.equal(parseSubjectSnapshot(manual.subjectSnapshot)?.recipientName, "Alex Client");

  const now = new Date();
  const subjectMls = `E2E${stamp}S`.slice(0, 16);
  const soldMls = [`E2E${stamp}A`, `E2E${stamp}B`, `E2E${stamp}C`].map((value) => value.slice(0, 16));
  ids.mls.push(subjectMls, ...soldMls);
  await prisma.listing.create({
    data: {
      mlsNumber: subjectMls,
      status: "ACTIVE",
      dataSource: "mls",
      propertyType: "DETACHED",
      listPrice: 900000,
      beds: 3,
      baths: 2,
      addressLine: "18 Example Crescent",
      city: "Toronto",
      lat: 43.7,
      lng: -79.4,
      description: "Isolated CMA subject",
      brokerageName: "E2E Brokerage",
      listedAt: now,
      updatedAtMls: now,
      isMock: true,
    },
  });
  for (const [index, mlsNumber] of soldMls.entries()) {
    await prisma.listing.create({
      data: {
        mlsNumber,
        status: "SOLD",
        dataSource: "mls",
        propertyType: "DETACHED",
        listPrice: 880000 + index * 10000,
        soldPrice: 860000 + index * 15000,
        beds: 3,
        baths: 2,
        addressLine: `${20 + index} Example Crescent`,
        city: "Toronto",
        lat: 43.701 + index * 0.001,
        lng: -79.401,
        description: "Isolated sold comparable",
        brokerageName: "E2E Brokerage",
        listedAt: new Date(now.getTime() - 40 * 86400000),
        soldAt: new Date(now.getTime() - 10 * 86400000),
        updatedAtMls: now,
        isMock: true,
      },
    });
  }
  const autoFound = await findAdvancedComps({ subjectMls });
  assert.equal("error" in autoFound, false);
  if ("error" in autoFound) return;
  assert.ok(autoFound.selectedComps.some((comp) => comp.role === "SOLD" && comp.property.soldPrice));
  const autoAnalysis = analyzeSelectedComps(autoFound.selectedComps);
  const auto = await prisma.cmaReport.create({
    data: {
      workspaceId: workspace.id,
      agentId: agent.id,
      leadId: null,
      listingMls: subjectMls,
      subjectMls,
      subjectAddress: autoFound.subject.addressLine,
      city: autoFound.subject.city,
      summary: autoFound.summary,
      comps: [],
      subjectSnapshot: autoFound.subject as Prisma.InputJsonValue,
      selectedComps: { version: 1, items: autoFound.selectedComps } as Prisma.InputJsonValue,
      analysis: autoAnalysis as Prisma.InputJsonValue,
    },
  });
  ids.reportIds.push(auto.id);
  assert.equal(readShareGrant(parseSubjectSnapshot(auto.subjectSnapshot)), null);

  const html = renderCmaPrintHtml(buildCmaPresentationDto({
    report: auto,
    brand: buildLegacyHouzzatBrand("cma-e2e"),
    agent: { name: agent.name, email: agent.email, phone: null, designation: null },
    preparedForName: "Alex Client",
  }));
  assert.match(html, /Prepared for/);
  assert.match(html, /Recorded sold price|Alex Client/);
  assert.match(html, /860,000|860000/);

  const beforeLead = await issueCmaInvitation({
    reportId: manual.id,
    workspaceId: workspace.id,
    actorUserId: agent.id,
  });
  assert.equal(beforeLead.ok, false);

  const lead = await prisma.lead.create({
    data: {
      workspaceId: workspace.id,
      organizationId: org.id,
      customerId: buyer.id,
      assignedAgentId: agent.id,
      source: "OTHER",
    },
  });
  const emptyLead = await prisma.lead.create({
    data: {
      workspaceId: workspace.id,
      organizationId: org.id,
      customerId: null,
      prospectName: "No Account",
      prospectEmail: `prospect-${stamp}@example.invalid`,
      assignedAgentId: agent.id,
      source: "OTHER",
    },
  });
  ids.leadIds.push(lead.id, emptyLead.id);

  const storedBefore = parseSubjectSnapshot(manual.subjectSnapshot);
  assert.ok(storedBefore);
  const attached = applyAgentSnapshotEdit(storedBefore, {
    recipientName: "Alex Client",
    leadChanged: true,
  });
  const forged = {
    ...attached,
    shareGrant: {
      recipientUserId: forwarded.id,
      leadId: lead.id,
      expiresAt: new Date(Date.now() + 86400000).toISOString(),
    },
  };
  const stripped = retainServerShareState(attached, forged);
  assert.equal(stripped.shareGrant, undefined);
  await prisma.cmaReport.update({
    where: { id: manual.id },
    data: {
      leadId: lead.id,
      subjectSnapshot: stripped as Prisma.InputJsonValue,
    },
  });

  await recordCmaCreated({
    leadId: lead.id,
    reportId: manual.id,
    actorUserId: agent.id,
  });

  await prisma.cmaReport.update({
    where: { id: manual.id },
    data: { leadId: emptyLead.id },
  });
  const noAccount = await issueCmaInvitation({
    reportId: manual.id,
    workspaceId: workspace.id,
    actorUserId: agent.id,
  });
  assert.equal(noAccount.ok, false);
  if (noAccount.ok) return;
  assert.match(noAccount.message, /no consumer account/i);

  await prisma.cmaReport.update({
    where: { id: manual.id },
    data: { leadId: lead.id },
  });
  const issued = await issueCmaInvitation({
    reportId: manual.id,
    workspaceId: workspace.id,
    actorUserId: agent.id,
  });
  assert.equal(issued.ok, true);
  if (!issued.ok) return;
  assert.equal(issued.text.includes("$"), false);
  assert.equal(/sold/i.test(issued.text), false);

  const bound = await prisma.cmaReport.findUniqueOrThrow({ where: { id: manual.id } });
  const grant = readShareGrant(parseSubjectSnapshot(bound.subjectSnapshot));
  assert.equal(grant?.recipientUserId, buyer.id);
  const buyerAfter = await prisma.user.findUniqueOrThrow({ where: { id: buyer.id } });
  assert.equal(buyerAfter.emailVerified, null);
  assert.equal(buyerAfter.vowAcceptedAt, null);
  assert.equal(buyerAfter.password, null);
  const storedGrant = parseSubjectSnapshot(bound.subjectSnapshot);
  assert.ok(storedGrant?.shareGrant);
  const renamed = applyAgentSnapshotEdit(storedGrant, {
    recipientName: "Alex Client",
    leadChanged: false,
  });
  const attacked = retainServerShareState(renamed, {
    ...renamed,
    shareGrant: {
      recipientUserId: forwarded.id,
      leadId: lead.id,
      expiresAt: storedGrant.shareGrant.expiresAt,
    },
  });
  assert.equal(attacked.shareGrant?.recipientUserId, buyer.id);
  await prisma.cmaReport.update({
    where: { id: bound.id },
    data: { subjectSnapshot: attacked as Prisma.InputJsonValue },
  });

  const viewer = (user: typeof buyerAfter) => ({
    id: user.id,
    workspaceId: user.workspaceId,
    role: user.role,
    emailVerified: user.emailVerified,
    vowAcceptedAt: user.vowAcceptedAt,
    vowVersion: user.vowVersion,
  });
  const access = (user: typeof buyerAfter, report = bound) => evaluateCmaRecipientAccess({
    grant: readShareGrant(parseSubjectSnapshot(report.subjectSnapshot)),
    revokedAt: report.revokedAt,
    reportWorkspaceId: workspace.id,
    viewer: viewer(user),
    now: new Date(),
  });
  assert.equal(access(buyerAfter).reason, "EMAIL_UNVERIFIED");
  assert.equal(access(forwarded).reason, "WRONG_RECIPIENT");
  assert.equal(access(otherTenant).ok, false);
  const crossTenant = evaluateCmaRecipientAccess({
    grant: readShareGrant(parseSubjectSnapshot(bound.subjectSnapshot)),
    revokedAt: bound.revokedAt,
    reportWorkspaceId: workspace.id,
    viewer: {
      id: buyer.id,
      workspaceId: otherWorkspace.id,
      role: "BUYER",
      emailVerified: new Date(),
      vowAcceptedAt: new Date(),
      vowVersion: VOW_VERSION,
    },
    now: new Date(),
  });
  assert.equal(crossTenant.reason, "WRONG_TENANT");

  const emailDecision = decideEmailAccessRequest({
    account: { role: buyerAfter.role, disabledAt: null, phoneE164: buyerAfter.phoneE164 },
    submittedPhoneE164: "+14165550100",
    outstandingSignInTokens: 0,
  });
  assert.equal(emailDecision.action, "send");
  assert.equal(safeInternalCallbackUrl(`/cma/${bound.token}`), `/cma/${bound.token}`);

  await prisma.user.update({
    where: { id: buyer.id },
    data: { emailVerified: new Date() },
  });
  const verifiedOnly = await prisma.user.findUniqueOrThrow({ where: { id: buyer.id } });
  assert.equal(access(verifiedOnly).reason, "VOW_REQUIRED");
  await prisma.user.update({
    where: { id: buyer.id },
    data: { vowAcceptedAt: new Date(), vowVersion: "1999-01-1" },
  });
  const oldVow = await prisma.user.findUniqueOrThrow({ where: { id: buyer.id } });
  assert.equal(access(oldVow).reason, "VOW_REQUIRED");
  await prisma.user.update({
    where: { id: buyer.id },
    data: { vowAcceptedAt: new Date(), vowVersion: VOW_VERSION },
  });
  const eligible = await prisma.user.findUniqueOrThrow({ where: { id: buyer.id } });
  assert.equal(access(eligible).ok, true);

  const snapshot = parseSubjectSnapshot(bound.subjectSnapshot);
  assert.ok(snapshot);
  await markAuthorizedCmaView({
    reportId: bound.id,
    leadId: lead.id,
    snapshot,
    viewerId: buyer.id,
  });
  await markAuthorizedCmaView({
    reportId: bound.id,
    leadId: lead.id,
    snapshot: parseSubjectSnapshot((await prisma.cmaReport.findUniqueOrThrow({ where: { id: bound.id } })).subjectSnapshot)!,
    viewerId: buyer.id,
  });
  const views = await prisma.leadActivity.count({
    where: { leadId: lead.id, type: "cma_viewed" },
  });
  assert.equal(views, 1);
  const created = await prisma.leadActivity.count({
    where: { leadId: lead.id, type: "cma_created" },
  });
  assert.equal(created, 1);
  const prepared = await deliverCmaInvitation({
    channel: "link",
    issued,
    actor: { user: { id: agent.id } } as never,
  });
  assert.equal(prepared.ok, true);
  const sent = await prisma.leadActivity.count({
    where: { leadId: lead.id, type: "cma_invitation_sent" },
  });
  assert.equal(sent, 1);
  const existingAccount = await findTenantUserIdByEmail(workspace.id, buyer.email);
  assert.equal(existingAccount?.id, buyer.id);

  const invitationMail = renderCmaEmail({
    agentName: "E2E Agent",
    tenantDisplayName: "E2E Brokerage",
    subjectAddress: "18 Example Crescent",
    subjectCity: "Toronto",
    cmaUrl: issued.url,
    recommendedListPrice: 900000,
    invitationOnly: true,
  });
  assert.equal(invitationMail.text.includes("$"), false);
  assert.equal(/sold/i.test(invitationMail.text), false);

  await prisma.cmaReport.update({
    where: { id: bound.id },
    data: { revokedAt: new Date() },
  });
  const revoked = await prisma.cmaReport.findUniqueOrThrow({ where: { id: bound.id } });
  assert.equal(access(eligible, revoked).reason, "REVOKED");
  assert.equal(revoked.agentId, agent.id);

  const renewed = await issueCmaInvitation({
    reportId: bound.id,
    workspaceId: workspace.id,
    actorUserId: agent.id,
    renewOnly: true,
    now: new Date(Date.now() - 8 * 86400000),
  });
  assert.equal(renewed.ok, true);
  const expired = await prisma.cmaReport.findUniqueOrThrow({ where: { id: bound.id } });
  assert.equal(expired.revokedAt, null);
  assert.equal(access(eligible, expired).reason, "EXPIRED");

  console.log("cma-recipient-journey: ok");
}

async function run() {
  try {
    await main();
  } finally {
    const prisma = cleanupPrisma;
    if (prisma) {
      await prisma.leadActivity.deleteMany({ where: { leadId: { in: ids.leadIds } } });
      await prisma.cmaReport.deleteMany({ where: { id: { in: ids.reportIds } } });
      await prisma.lead.deleteMany({ where: { id: { in: ids.leadIds } } });
      await prisma.listing.deleteMany({ where: { mlsNumber: { in: ids.mls } } });
      await prisma.user.deleteMany({ where: { id: { in: ids.userIds } } });
      if (ids.workspaceId) await prisma.workspace.delete({ where: { id: ids.workspaceId } }).catch(() => undefined);
      if (ids.otherWorkspaceId) await prisma.workspace.delete({ where: { id: ids.otherWorkspaceId } }).catch(() => undefined);
      if (ids.orgId) await prisma.organization.delete({ where: { id: ids.orgId } }).catch(() => undefined);
      await prisma.$disconnect();
    }
  }
}

run().catch((error: unknown) => {
  console.error(error);
  process.exitCode = 1;
});
