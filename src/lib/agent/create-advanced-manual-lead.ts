/**
 * Agent-added customer with the same buyer and seller account capabilities
 * as a website signup. Does not set a password, verify the login, publish a
 * listing, or send the customer-introduction SMS.
 * CSV import keeps createManualLead and does not use this path.
 */

import type { Prisma } from "@prisma/client";
import { createOrReuseAreaMonitor } from "@/lib/account/area-monitor-create";
import {
  applyCategoryDelivery,
  consentEventColumns,
  planAdvancedLead,
  AGENT_CATEGORY_ALLOW_SOURCE,
  AGENT_CATEGORY_DENY_SOURCE,
} from "@/lib/agent/advanced-lead-plan";
import {
  advisoryLockKeys,
  LeadAlreadyExistsError,
  matchWorkspaceLeadDuplicates,
  workspaceLeadDuplicateUserWhere,
  type DuplicateMatch,
} from "@/lib/agent/advanced-lead-duplicates";
import type { AdvancedLeadRequest } from "@/lib/agent/advanced-lead-request";
import { LEAD_CONTACT_ATTESTATION } from "@/lib/agent/advanced-lead-request";
import { assertUserMayBeLeadCustomer } from "@/lib/agent/lead-customer-workspace-guard";
import { createCallNewLeadTask } from "@/lib/agent/lead-intake";
import { createPhoneOnlyProspectLead } from "@/lib/agent/create-phone-only-lead";
import { normalizeLeadEmail } from "@/lib/agent/lead-identity";
import { upsertBuyerConfirmedPreference } from "@/lib/auth/buyer-confirmed-preference";
import {
  buildQualificationSavedSearchQuery,
  qualificationSavedSearchName,
  queryHasQualificationMarker,
  resolveQualificationIsPrimary,
} from "@/lib/auth/qualification-saved-search";
import { prisma } from "@/lib/prisma";
import { resolvePropertyAddress } from "@/lib/property-address/resolve-address";
import {
  InvalidContactPhoneError,
  parsePhoneColumnsForWrite,
} from "@/lib/sms/e164";

export type ResolvedSellerAddress = {
  formatted: string;
  city: string | null;
  community: string | null;
  lat: number | null;
  lng: number | null;
  unit: string | null;
};

export type AddressResolver = (
  query: string,
) => Promise<ResolvedSellerAddress | null>;

export type AdvancedLeadCreateResult = {
  leadId: string;
  customerId: string | null;
  created: true;
  profiles: { buyer: boolean; seller: boolean };
  savedSearch: "created" | "updated" | "skipped";
  areaWatch: "created" | "reused" | "skipped" | "unresolved";
  email: { buyerDigest: boolean; sellerReport: boolean };
  duplicates?: never;
};

async function defaultResolveAddress(
  query: string,
): Promise<ResolvedSellerAddress | null> {
  const resolved = await resolvePropertyAddress(
    { query },
    { entitlement: undefined },
  );
  if (!resolved.ok) return null;
  const address = resolved.address;
  return {
    formatted: address.formattedAddress.trim(),
    city: address.city?.trim() || null,
    community: address.community?.trim() || null,
    lat: address.lat,
    lng: address.lng,
    unit: address.unitNumber?.trim() || null,
  };
}

async function lockIdentities(
  tx: Prisma.TransactionClient,
  workspaceId: string,
  email: string,
  phoneE164: string | null,
) {
  for (const key of advisoryLockKeys(workspaceId, email, phoneE164)) {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${key}))`;
  }
}

async function configureSavedSearch(
  tx: Prisma.TransactionClient,
  input: {
    userId: string;
    request: AdvancedLeadRequest;
    emailAlerts: boolean;
  },
): Promise<"created" | "updated"> {
  const search = input.request.buyerSearch;
  const query = buildQualificationSavedSearchQuery({
    cities: search?.cities,
    communities: search?.communities,
    propertyTypes: search?.propertyTypes,
    minPrice: search?.minPrice,
    maxPrice: search?.maxPrice,
    minBeds: search?.minBeds,
    minBaths: search?.minBaths,
    transactionType: search?.transactionType,
  });
  const name = qualificationSavedSearchName({
    cities: search?.cities,
    minPrice: search?.minPrice,
    maxPrice: search?.maxPrice,
  });
  const existing = await tx.savedSearch.findMany({
    where: { userId: input.userId },
    select: { id: true, query: true, isPrimary: true, emailAlerts: true },
    orderBy: [{ isPrimary: "desc" }, { updatedAt: "desc" }],
    take: 40,
  });
  const match =
    existing.find((row) => queryHasQualificationMarker(row.query)) ?? null;
  const otherPrimary =
    existing.find((row) => row.isPrimary && (!match || row.id !== match.id)) ??
    null;
  const asPrimary = resolveQualificationIsPrimary({
    otherPrimaryId: otherPrimary?.id ?? null,
    qualificationId: match?.id ?? null,
    qualificationIsAlreadyPrimary: Boolean(match?.isPrimary),
  });
  const emailAlerts = match?.emailAlerts === false ? false : input.emailAlerts;
  await tx.savedSearch.updateMany({
    where: {
      userId: input.userId,
      isHomepageActive: true,
      ...(match ? { NOT: { id: match.id } } : {}),
    },
    data: { isHomepageActive: false },
  });
  if (match) {
    await tx.savedSearch.update({
      where: { id: match.id },
      data: {
        name,
        query: query as Prisma.InputJsonValue,
        isPrimary: asPrimary,
        isHomepageActive: true,
        emailAlerts,
        smsAlerts: false,
      },
    });
    return "updated";
  }
  await tx.savedSearch.create({
    data: {
      userId: input.userId,
      name,
      query: query as Prisma.InputJsonValue,
      emailAlerts,
      smsAlerts: false,
      isPrimary: asPrimary,
      isHomepageActive: true,
    },
  });
  return "created";
}

export async function createAdvancedManualLead(input: {
  workspaceId: string;
  organizationId: string;
  agentId: string;
  request: AdvancedLeadRequest;
  now?: Date;
  resolveAddress?: AddressResolver;
}): Promise<AdvancedLeadCreateResult> {
  const workspaceId = input.workspaceId.trim();
  if (!workspaceId) throw new Error("Workspace required.");
  const email = normalizeLeadEmail(input.request.email);
  if (!email) {
    return createPhoneOnlyProspectLead(input);
  }
  const phoneRaw = input.request.phone?.trim() || null;
  const parsedPhone = parsePhoneColumnsForWrite(phoneRaw);
  if (!parsedPhone.ok) throw new InvalidContactPhoneError(parsedPhone.error);
  const phoneE164 = parsedPhone.columns.phoneE164 ?? null;
  const now = input.now ?? new Date();
  const resolveAddress = input.resolveAddress ?? defaultResolveAddress;
  const sellerQuery = input.request.sellerProperty?.address.trim() || "";
  const resolvedAddress = sellerQuery ? await resolveAddress(sellerQuery) : null;

  const created = await prisma.$transaction(async (tx) => {
    await lockIdentities(tx, workspaceId, email, phoneE164);
    const identityUsers = await tx.user.findMany({
      where: workspaceLeadDuplicateUserWhere(workspaceId, email, phoneE164),
      select: {
        email: true,
        phoneE164: true,
        leads: {
          where: { workspaceId },
          select: { id: true, assignedAgentId: true },
        },
      },
    });
    const matches = matchWorkspaceLeadDuplicates({
      email,
      phoneE164,
      rows: identityUsers.flatMap((user) =>
        user.leads.map((lead) => ({
          leadId: lead.id,
          assignedAgentId: lead.assignedAgentId,
          email: user.email,
          phoneE164: user.phoneE164,
        })),
      ),
    });
    const prospectRows = await tx.lead.findMany({
      where: {
        workspaceId,
        OR: [
          { prospectEmail: email },
          ...(phoneE164 ? [{ prospectPhoneE164: phoneE164 }] : []),
        ],
      },
      select: {
        id: true,
        assignedAgentId: true,
        prospectEmail: true,
        prospectPhoneE164: true,
      },
    });
    const prospectMatches = matchWorkspaceLeadDuplicates({
      email,
      phoneE164,
      rows: prospectRows.map((lead) => ({
        leadId: lead.id,
        assignedAgentId: lead.assignedAgentId,
        email: lead.prospectEmail,
        phoneE164: lead.prospectPhoneE164,
      })),
    });
    const combined = [...matches, ...prospectMatches];
    if (combined.length > 0) throw new LeadAlreadyExistsError(combined);

    const existing = await tx.user.findFirst({
      where: { email, workspaceId },
      select: {
        id: true,
        name: true,
        phone: true,
        phoneE164: true,
        homeAddress: true,
        isBuyer: true,
        isSeller: true,
        emailAlertsEnabled: true,
        caslConsentAt: true,
      },
    });
    const emailSuppressed = Boolean(
      await tx.emailSuppression.findFirst({
        where: {
          workspaceId,
          OR: [
            { emailNormalized: email },
            ...(existing ? [{ userId: existing.id }] : []),
          ],
        },
        select: { id: true },
      }),
    );
    const smsSuppressed = phoneE164
      ? Boolean(
          await tx.smsSuppression.findFirst({
            where: { workspaceId, phoneE164 },
            select: { id: true },
          }),
        )
      : false;
    const preferenceRows = existing
      ? await tx.communicationPreference.findMany({
          where: {
            userId: existing.id,
            channel: "EMAIL",
            category: { in: ["BUYER_DIGEST", "SELLER_REPORT"] },
          },
          select: { category: true, enabled: true },
        })
      : [];
    const buyerPref = preferenceRows.find(
      (row) => row.category === "BUYER_DIGEST",
    );
    const sellerPref = preferenceRows.find(
      (row) => row.category === "SELLER_REPORT",
    );
    const plan = planAdvancedLead(
      input.request,
      {
        isNew: !existing,
        isBuyer: existing?.isBuyer ?? false,
        isSeller: existing?.isSeller ?? false,
        emailAlertsEnabled:
          existing?.emailAlertsEnabled ?? Boolean(input.request.consent),
        emailSuppressed,
        smsSuppressed,
        caslConsentAt: existing?.caslConsentAt ?? null,
        categoryExplicit: {
          ...(buyerPref ? { buyer_digest: buyerPref.enabled } : {}),
          ...(sellerPref ? { seller_report: sellerPref.enabled } : {}),
        },
      },
      now,
    );

    const homeWrite =
      resolvedAddress && !existing?.homeAddress?.trim()
        ? {
            homeAddress: resolvedAddress.formatted,
            homeLat: resolvedAddress.lat,
            homeLng: resolvedAddress.lng,
            homeUnit: resolvedAddress.unit,
          }
        : {};
    const phoneWrite =
      phoneE164 && !existing?.phone && !existing?.phoneE164
        ? parsedPhone.columns
        : {};

    const customer = existing
      ? await tx.user.update({
          where: { id: existing.id },
          data: {
            ...(existing.name ? {} : { name: input.request.name.trim() }),
            ...(plan.account.setUserIsBuyer ? { isBuyer: true } : {}),
            ...(plan.account.setUserIsSeller ? { isSeller: true } : {}),
            ...(plan.setCaslConsentAt ? { caslConsentAt: now } : {}),
            ...phoneWrite,
            ...homeWrite,
          },
          select: { id: true },
        })
      : await tx.user.create({
          data: {
            email,
            workspaceId,
            name: input.request.name.trim(),
            role: "BUYER",
            isBuyer: plan.flags.isBuyer,
            isSeller: plan.flags.isSeller,
            activeMode: plan.flags.activeMode,
            ...parsedPhone.columns,
            ...homeWrite,
            ...(plan.setCaslConsentAt ? { caslConsentAt: now } : {}),
          },
          select: { id: true },
        });

    await assertUserMayBeLeadCustomer({
      userId: customer.id,
      workspaceId,
      db: tx,
    });

    const lead = await tx.lead.create({
      data: {
        workspaceId,
        organizationId: input.organizationId,
        customerId: customer.id,
        assignedAgentId: input.agentId,
        source:
          input.request.manualSource === "Open House" ? "OPEN_HOUSE" : "OTHER",
        notes: input.request.notes?.trim() || null,
        isBuyer: plan.lead.isBuyer,
        isSeller: plan.lead.isSeller,
        intent: plan.lead.intent,
        score: 10,
        contactConsentAt:
          plan.setCaslConsentAt ||
          (input.request.consent?.basis === "express" &&
            plan.writeConsentEvent &&
            !emailSuppressed &&
            (existing?.emailAlertsEnabled ?? true) !== false)
            ? now
            : null,
      },
      select: { id: true },
    });

    await tx.leadActivity.create({
      data: {
        leadId: lead.id,
        userId: input.agentId,
        type: "created",
        body: `${
          plan.lead.isSeller
            ? plan.lead.isBuyer
              ? "Manual lead created. Buyer and seller profiles activated."
              : "Manual lead created. Seller profile activated."
            : "Manual lead created. Buyer profile activated."
        }${
          input.request.manualSource
            ? ` Source: ${input.request.manualSource}.`
            : ""
        }`,
      },
    });

    await tx.leadContactAttestation.create({
      data: {
        workspaceId,
        leadId: lead.id,
        recordedByUserId: input.agentId,
        statement: LEAD_CONTACT_ATTESTATION,
      },
    });

    if (plan.writeConsentEvent && input.request.consent) {
      const columns = consentEventColumns(input.request.consent);
      await tx.consentEvent.create({
        data: {
          userId: customer.id,
          leadId: lead.id,
          email,
          kind: "agent_recorded_contact",
          version: "1",
          workspaceId,
          recordedByUserId: input.agentId,
          provenance: "AGENT_RECORDED",
          basis: columns.basis,
          method: columns.method,
          obtainedAt: columns.obtainedAt,
          scope: input.request.consent.scope ?? [],
          authorizedChannels: input.request.consent.authorizedChannels ?? [],
          evidenceRef: input.request.consent.evidenceRef ?? null,
          expressObtainedBy: columns.expressObtainedBy,
          disclosuresConfirmed: columns.disclosuresConfirmed,
          impliedRelationship: columns.impliedRelationship,
          effectiveFrom: columns.effectiveFrom,
          expiresAt: columns.expiresAt,
        },
      });
    }

    await writeCategory(tx, {
      userId: customer.id,
      workspaceId,
      email,
      leadId: lead.id,
      category: "BUYER_DIGEST",
      existing: buyerPref?.enabled ?? null,
      delivery: plan.buyerDigestWrite,
      agentId: input.agentId,
    });
    await writeCategory(tx, {
      userId: customer.id,
      workspaceId,
      email,
      leadId: lead.id,
      category: "SELLER_REPORT",
      existing: sellerPref?.enabled ?? null,
      delivery: plan.sellerReportWrite,
      agentId: input.agentId,
    });

    let savedSearch: "created" | "updated" | "skipped" = "skipped";
    if (plan.savedSearch) {
      savedSearch = await configureSavedSearch(tx, {
        userId: customer.id,
        request: input.request,
        emailAlerts: plan.email.savedSearchEmailAlerts,
      });
      await upsertBuyerConfirmedPreference(tx, {
        workspaceId,
        userId: customer.id,
        cities: input.request.buyerSearch?.cities,
        communities: input.request.buyerSearch?.communities,
        propertyTypes: input.request.buyerSearch?.propertyTypes,
        minPrice: input.request.buyerSearch?.minPrice,
        maxPrice: input.request.buyerSearch?.maxPrice,
        minBeds: input.request.buyerSearch?.minBeds,
        transactionType: input.request.buyerSearch?.transactionType,
        source: "confirmed",
      });
    }

    let areaWatch: AdvancedLeadCreateResult["areaWatch"] = "skipped";
    if (sellerQuery && !resolvedAddress) areaWatch = "unresolved";
    if (resolvedAddress?.city) {
      const watch = await createOrReuseAreaMonitor(
        {
          findEquivalent: (criteria) =>
            tx.areaMonitor.findFirst({ where: criteria }),
          create: (row) =>
            tx.areaMonitor.create({
              data: {
                ...row,
                name: resolvedAddress.community || resolvedAddress.city || "Neighbourhood",
              },
            }),
        },
        {
          userId: customer.id,
          city: resolvedAddress.city,
          community: resolvedAddress.community,
          transactionType: "SALE",
          segment: "RESIDENTIAL",
          notifyNew: true,
          notifySold: true,
          emailAlerts: plan.email.sellerNeighbourhoodEmail,
          lastSeenListingAt: now,
        },
      );
      areaWatch = watch.alreadyWatching ? "reused" : "created";
    }

    return {
      leadId: lead.id,
      customerId: customer.id,
      profiles: { buyer: plan.lead.isBuyer, seller: plan.lead.isSeller },
      savedSearch,
      areaWatch,
      email: {
        buyerDigest: plan.email.savedSearchEmailAlerts,
        sellerReport: plan.email.sellerNeighbourhoodEmail,
      },
    };
  });

  await createCallNewLeadTask({
    leadId: created.leadId,
    assigneeId: input.agentId,
    organizationId: input.organizationId,
    createdById: input.agentId,
  });

  return { ...created, created: true };
}

async function writeCategory(
  tx: Prisma.TransactionClient,
  input: {
    userId: string;
    workspaceId: string;
    email: string;
    leadId: string;
    category: "BUYER_DIGEST" | "SELLER_REPORT";
    existing: boolean | null;
    delivery: "allow" | "deny" | "leave";
    agentId: string;
  },
) {
  const action = applyCategoryDelivery(input.existing, input.delivery);
  if (action === "skip") return;
  const enabled = action === "allow";
  await tx.communicationPreference.upsert({
    where: {
      userId_category_channel: {
        userId: input.userId,
        category: input.category,
        channel: "EMAIL",
      },
    },
    create: {
      userId: input.userId,
      workspaceId: input.workspaceId,
      category: input.category,
      channel: "EMAIL",
      enabled,
    },
    update: { enabled, workspaceId: input.workspaceId },
  });
  await tx.communicationPreferenceEvent.create({
    data: {
      workspaceId: input.workspaceId,
      userId: input.userId,
      leadId: input.leadId,
      emailNormalized: input.email,
      kind: enabled ? "preference_category_on" : "preference_category_off",
      category: input.category,
      channel: "EMAIL",
      previousState: { explicit: input.existing != null, enabled: input.existing },
      resultingState: { explicit: true, enabled },
      source: enabled ? AGENT_CATEGORY_ALLOW_SOURCE : AGENT_CATEGORY_DENY_SOURCE,
      meta: { recordedByUserId: input.agentId },
    },
  });
}

export function duplicateResponse(matches: {
  field: "email" | "phone";
  leadId?: string;
}[]): {
  ok: false;
  code: "LEAD_ALREADY_EXISTS";
  error: string;
  message: string;
  matches: { field: "email" | "phone"; leadId?: string }[];
} {
  return {
    ok: false,
    code: "LEAD_ALREADY_EXISTS",
    error: "A lead with this email or phone already exists in this workspace.",
    message: "A lead with this email or phone already exists in this workspace.",
    matches,
  };
}
