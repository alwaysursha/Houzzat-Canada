/**
 * Master Admin workspace preparation before payment.
 * No database, Stripe charge, or email send.
 * Run: pnpm exec tsx scripts/master-admin-prepare-workspace-selftest.ts
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import type { PrismaClient } from "@prisma/client";
import { provisioningPhoneSeedFromProspect } from "../src/lib/platform/activation/sync-owner-canonical-profile";
import {
  assessDraftOfferForPreparation,
  linkDraftOfferForPreparedWorkspace,
  type DraftOfferPreparationRow,
} from "../src/lib/platform/offers/manage";
import { CommercialOfferActionError } from "../src/lib/platform/offers/errors";
import {
  placeholderSubscriptionCanBeSuperseded,
  selectProvisionWorkspaceTarget,
} from "../src/lib/platform/onboarding/prepared-workspace";
import {
  COMPLIMENTARY_WORKSPACE_AUTHORIZATION,
  provisionComplimentaryWorkspace,
} from "../src/lib/platform/provisioning/complimentary";
import { ProvisioningActionError } from "../src/lib/platform/provisioning/errors";
import {
  clearHostResolutionCacheForTests,
  createFixtureHostResolutionDeps,
  resolveWorkspaceFromHostname,
} from "../src/lib/tenancy/resolve-workspace-host";
import {
  DEFAULT_TEMPLATE_ID,
  resolveTemplateIdFromThemeId,
} from "../src/lib/tenancy/templates";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");

const draftOffer = (patch: Partial<DraftOfferPreparationRow> = {}): DraftOfferPreparationRow => ({
  id: "offer_draft",
  prospectId: "prospect_a",
  status: "DRAFT",
  workspaceId: null,
  planCode: "TEAM",
  billingCadence: "MONTHLY",
  negotiatedRecurringAmountCents: 29900,
  setupFeeCents: 34900,
  includedSeats: 4,
  additionalSeats: 1,
  ...patch,
});

function operatorPrisma(role: string, status: string): PrismaClient {
  return {
    platformOperator: {
      async findUnique() {
        return { id: "op_admin", role, status };
      },
    },
    workspace: {
      async findUnique() {
        throw new Error("workspace must not be read");
      },
      async create() {
        throw new Error("workspace must not be created");
      },
    },
  } as unknown as PrismaClient;
}

function offerPrisma(offer: DraftOfferPreparationRow): PrismaClient {
  return {
    workspace: {
      async findUnique() {
        return { id: "ws_prepared" };
      },
    },
    commercialOffer: {
      async findUnique(args: { where: { id?: string; workspaceId?: string | null } }) {
        if (args.where.id) return offer.id === args.where.id ? offer : null;
        return offer.workspaceId === args.where.workspaceId ? offer : null;
      },
      async update(args: { where: { id: string }; data: { workspaceId: string | null } }) {
        if (offer.id !== args.where.id) throw new Error("offer missing");
        offer.workspaceId = args.data.workspaceId;
        return offer;
      },
    },
  } as unknown as PrismaClient;
}

async function main() {
  await assert.rejects(
    () =>
      provisionComplimentaryWorkspace({
        prisma: operatorPrisma("SALES", "ACTIVE"),
        operatorId: "op_sales",
        authorization: COMPLIMENTARY_WORKSPACE_AUTHORIZATION,
        slug: "example-brand",
        displayName: "Team Example Brand",
        ownerName: "Example Owner",
        ownerEmail: "owner@example-brand.test",
        ownerPhone: "4165550100",
        brokerageName: "Example Brokerage Inc",
        brokeragePhone: "9055550199",
        planCode: "TEAM",
      }),
    (error: unknown) =>
      error instanceof ProvisioningActionError && error.code === "MASTER_ADMIN_REQUIRED",
  );

  await assert.rejects(
    () =>
      provisionComplimentaryWorkspace({
        prisma: operatorPrisma("MASTER_ADMIN", "DISABLED"),
        operatorId: "op_admin",
        authorization: COMPLIMENTARY_WORKSPACE_AUTHORIZATION,
        slug: "example-brand",
        displayName: "Team Example Brand",
        ownerName: "Example Owner",
        ownerEmail: "owner@example-brand.test",
        ownerPhone: "4165550100",
        brokerageName: "Example Brokerage Inc",
        planCode: "TEAM",
      }),
    (error: unknown) =>
      error instanceof ProvisioningActionError && error.code === "MASTER_ADMIN_REQUIRED",
  );

  await assert.rejects(
    () =>
      provisionComplimentaryWorkspace({
        prisma: operatorPrisma("MASTER_ADMIN", "ACTIVE"),
        operatorId: "op_admin",
        authorization: "SEND_PAYMENT",
        slug: "example-brand",
        displayName: "Team Example Brand",
        ownerName: "Example Owner",
        ownerEmail: "owner@example-brand.test",
        ownerPhone: "4165550100",
        brokerageName: "Example Brokerage Inc",
        planCode: "TEAM",
      }),
    (error: unknown) =>
      error instanceof ProvisioningActionError && error.code === "AUTHORIZATION_REQUIRED",
  );

  await assert.rejects(
    () =>
      provisionComplimentaryWorkspace({
        prisma: operatorPrisma("MASTER_ADMIN", "ACTIVE"),
        operatorId: "op_admin",
        authorization: COMPLIMENTARY_WORKSPACE_AUTHORIZATION,
        slug: "houzzat",
        displayName: "Team Example Brand",
        ownerName: "Example Owner",
        ownerEmail: "owner@example-brand.test",
        ownerPhone: "4165550100",
        brokerageName: "Example Brokerage Inc",
        planCode: "TEAM",
      }),
    (error: unknown) =>
      error instanceof ProvisioningActionError && error.code === "RESERVED_SLUG",
  );

  await assert.rejects(
    () =>
      provisionComplimentaryWorkspace({
        prisma: operatorPrisma("MASTER_ADMIN", "ACTIVE"),
        operatorId: "op_admin",
        authorization: COMPLIMENTARY_WORKSPACE_AUTHORIZATION,
        slug: "example-brand",
        displayName: "Team Example Brand",
        ownerName: "Example Owner",
        ownerEmail: "owner@example-brand.test",
        ownerPhone: "4165550100",
        brokerageName: "Example Brokerage Inc",
        planCode: "TEAM",
        themeId: "team-signature:signature",
      }),
    (error: unknown) => error instanceof Error && error.message === "INVALID_THEME_ID",
  );

  assert.equal(resolveTemplateIdFromThemeId(null), DEFAULT_TEMPLATE_ID);

  const eligible = assessDraftOfferForPreparation({
    offer: draftOffer(),
    prospectId: "prospect_a",
    workspaceId: null,
  });
  assert.equal(eligible.ok, true);
  if (eligible.ok) assert.equal(eligible.alreadyLinked, false);

  const crossProspect = assessDraftOfferForPreparation({
    offer: draftOffer(),
    prospectId: "prospect_b",
    workspaceId: null,
  });
  assert.equal(crossProspect.ok, false);
  if (!crossProspect.ok) assert.equal(crossProspect.code, "OFFER_PROSPECT_MISMATCH");

  const sent = assessDraftOfferForPreparation({
    offer: draftOffer({ status: "SENT" }),
    prospectId: "prospect_a",
    workspaceId: null,
  });
  assert.equal(sent.ok, false);
  if (!sent.ok) assert.equal(sent.code, "OFFER_NOT_DRAFT");

  for (const status of ["EXPIRED", "CANCELLED", "VIEWED"] as const) {
    const rejected = assessDraftOfferForPreparation({
      offer: draftOffer({ status }),
      prospectId: "prospect_a",
      workspaceId: null,
    });
    assert.equal(rejected.ok, false);
    if (!rejected.ok) assert.equal(rejected.code, "OFFER_NOT_DRAFT");
  }

  const otherWorkspace = assessDraftOfferForPreparation({
    offer: draftOffer({ workspaceId: "ws_other" }),
    prospectId: "prospect_a",
    workspaceId: "ws_prepared",
  });
  assert.equal(otherWorkspace.ok, false);
  if (!otherWorkspace.ok) assert.equal(otherWorkspace.code, "OFFER_WORKSPACE_CONFLICT");

  const sameWorkspace = assessDraftOfferForPreparation({
    offer: draftOffer({ workspaceId: "ws_prepared" }),
    prospectId: "prospect_a",
    workspaceId: "ws_prepared",
  });
  assert.equal(sameWorkspace.ok, true);
  if (sameWorkspace.ok) assert.equal(sameWorkspace.alreadyLinked, true);

  const linked = await linkDraftOfferForPreparedWorkspace({
    prisma: offerPrisma(draftOffer()),
    offerId: "offer_draft",
    prospectId: "prospect_a",
    workspaceId: "ws_prepared",
  });
  assert.equal(linked.alreadyLinked, false);

  const preserved = draftOffer();
  const preserveDb = offerPrisma(preserved);
  await linkDraftOfferForPreparedWorkspace({
    prisma: preserveDb,
    offerId: "offer_draft",
    prospectId: "prospect_a",
    workspaceId: "ws_prepared",
  });
  assert.equal(preserved.negotiatedRecurringAmountCents, 29900);
  assert.equal(preserved.setupFeeCents, 34900);
  assert.equal(preserved.includedSeats, 4);
  assert.equal(preserved.additionalSeats, 1);
  assert.equal(preserved.status, "DRAFT");
  assert.equal(preserved.workspaceId, "ws_prepared");
  const again = await linkDraftOfferForPreparedWorkspace({
    prisma: preserveDb,
    offerId: "offer_draft",
    prospectId: "prospect_a",
    workspaceId: "ws_prepared",
  });
  assert.equal(again.alreadyLinked, true);
  assert.equal(preserved.negotiatedRecurringAmountCents, 29900);

  await assert.rejects(
    () =>
      linkDraftOfferForPreparedWorkspace({
        prisma: offerPrisma(draftOffer()),
        offerId: "offer_draft",
        prospectId: "prospect_b",
        workspaceId: "ws_prepared",
      }),
    (error: unknown) =>
      error instanceof CommercialOfferActionError && error.code === "OFFER_PROSPECT_MISMATCH",
  );

  assert.deepEqual(
    selectProvisionWorkspaceTarget({
      runWorkspaceId: null,
      subscriptionWorkspaceId: null,
      offerWorkspaceId: "ws_prepared",
    }),
    { kind: "existing", workspaceId: "ws_prepared" },
  );
  assert.equal(
    placeholderSubscriptionCanBeSuperseded({
      source: "INTERNAL",
      stripeSubscriptionId: null,
      stripeCheckoutSessionId: null,
    }),
    true,
  );
  assert.equal(
    placeholderSubscriptionCanBeSuperseded({
      source: "STRIPE",
      stripeSubscriptionId: "sub_live",
      stripeCheckoutSessionId: null,
    }),
    false,
  );

  const phone = provisioningPhoneSeedFromProspect("9055550199");
  assert.ok(phone);
  assert.notEqual(phone.phone, "");

  const prepareSource = readFileSync(
    join(root, "src/lib/platform/onboarding/manual-tenant.ts"),
    "utf8",
  );
  const prepareFn = prepareSource.slice(
    prepareSource.indexOf("export async function prepareWorkspaceBeforePayment"),
  );
  assert.equal(prepareFn.includes("sendCommercialOffer"), false);
  assert.equal(prepareFn.includes("notifyOfferInvitationEmail"), false);
  assert.equal(prepareFn.includes("stripe."), false);
  assert.equal(prepareFn.includes("themeId"), false);

  const launcher = readFileSync(
    join(root, "src/components/platform/PrepareWorkspaceLauncher.tsx"),
    "utf8",
  );
  assert.equal(launcher.includes("vanitahomes"), false);
  assert.equal(launcher.includes("4168055672"), false);
  assert.equal(launcher.includes("9054561177"), false);
  assert.equal(launcher.includes("prestige-collection"), false);
  assert.equal(launcher.includes("send-payment-invitation"), false);
  assert.equal(launcher.includes("+ Prepare Workspace"), true);

  const route = readFileSync(
    join(root, "src/app/api/platform/v1/workspaces/complimentary/route.ts"),
    "utf8",
  );
  assert.equal(route.includes("prepareWorkspaceBeforePayment"), true);
  assert.equal(route.includes("COMPLIMENTARY_WORKSPACE_AUTHORIZATION"), true);

  const checkout = readFileSync(join(root, "src/lib/platform/billing/checkout.ts"), "utf8");
  assert.equal(checkout.includes("preparedWorkspaceId: offer.workspaceId"), true);

  const previousScope = process.env.TENANT_DOMAIN_SCOPE;
  process.env.TENANT_DOMAIN_SCOPE = "workspace";
  clearHostResolutionCacheForTests();
  const isolated = await resolveWorkspaceFromHostname(
    "other-tenant.houzzatpro.com",
    createFixtureHostResolutionDeps([
      {
        hostname: "example-brand.houzzatpro.com",
        kind: "PLATFORM",
        role: "PRIMARY",
        workspaceId: "ws_prepared",
        workspaceSlug: "example-brand",
        domainStatus: "ACTIVE",
        workspaceStatus: "ACTIVE",
      },
    ]),
  );
  assert.equal(isolated.ok, false);
  const trial = await resolveWorkspaceFromHostname(
    "example-brand.houzzatpro.com",
    createFixtureHostResolutionDeps([
      {
        hostname: "example-brand.houzzatpro.com",
        kind: "PLATFORM",
        role: "PRIMARY",
        workspaceId: "ws_prepared",
        workspaceSlug: "example-brand",
        domainStatus: "ACTIVE",
        workspaceStatus: "TRIAL",
      },
    ]),
  );
  assert.equal(trial.ok, false);
  if (previousScope === undefined) delete process.env.TENANT_DOMAIN_SCOPE;
  else process.env.TENANT_DOMAIN_SCOPE = previousScope;
  clearHostResolutionCacheForTests();

  console.log("master-admin-prepare-workspace-selftest: ok");
}

void main();
