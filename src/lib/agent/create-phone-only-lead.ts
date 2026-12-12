/**
 * Manual CRM prospect with a phone number and no consumer account.
 *
 * Identity-linking limitation: this lead is not a User. Website registration
 * with the same phone does not attach it, grant CRM access, or merge history.
 * Linking requires an authorized, verified identity match. Until that exists,
 * the prospect and any later account stay separate. Adding an email updates
 * this lead; it does not create a password or mark the address verified.
 */

import type { Prisma } from "@prisma/client";
import {
  advisoryLockKeys,
  LeadAlreadyExistsError,
  matchWorkspaceLeadDuplicates,
  type DuplicateMatch,
} from "@/lib/agent/advanced-lead-duplicates";
import {
  selectedProfiles,
  type AdvancedLeadRequest,
} from "@/lib/agent/advanced-lead-request";
import { LEAD_CONTACT_ATTESTATION } from "@/lib/agent/advanced-lead-request";
import { finalizeWritableLeadClassification } from "@/lib/agent/lead-classification";
import { createCallNewLeadTask } from "@/lib/agent/lead-intake";
import { prisma } from "@/lib/prisma";
import { resolvePropertyAddress } from "@/lib/property-address/resolve-address";
import {
  InvalidContactPhoneError,
  parsePhoneColumnsForWrite,
} from "@/lib/sms/e164";

type ResolvedSellerAddress = {
  formatted: string;
  city: string | null;
  community: string | null;
  lat: number | null;
  lng: number | null;
  unit: string | null;
};

type AddressResolver = (query: string) => Promise<ResolvedSellerAddress | null>;

function isUniqueViolation(error: unknown): boolean {
  return (
    typeof error === "object" &&
    error !== null &&
    "code" in error &&
    (error as { code?: string }).code === "P2002"
  );
}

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

async function duplicateMatches(
  tx: Prisma.TransactionClient,
  workspaceId: string,
  phoneE164: string,
): Promise<DuplicateMatch[]> {
  const [users, prospects] = await Promise.all([
    tx.user.findMany({
      where: {
        workspaceId,
        phoneE164,
        leads: { some: { workspaceId } },
      },
      select: {
        phoneE164: true,
        leads: {
          where: { workspaceId },
          select: { id: true, assignedAgentId: true },
        },
      },
    }),
    tx.lead.findMany({
      where: { workspaceId, prospectPhoneE164: phoneE164 },
      select: { id: true, assignedAgentId: true, prospectPhoneE164: true },
    }),
  ]);
  const rows = [
    ...users.flatMap((user) =>
      user.leads.map((lead) => ({
        leadId: lead.id,
        assignedAgentId: lead.assignedAgentId,
        email: null,
        phoneE164: user.phoneE164,
      })),
    ),
    ...prospects.map((lead) => ({
      leadId: lead.id,
      assignedAgentId: lead.assignedAgentId,
      email: null,
      phoneE164: lead.prospectPhoneE164,
    })),
  ];
  return matchWorkspaceLeadDuplicates({
    email: null,
    phoneE164,
    rows,
  });
}

export async function createPhoneOnlyProspectLead(input: {
  workspaceId: string;
  organizationId: string;
  agentId: string;
  request: AdvancedLeadRequest;
  now?: Date;
  resolveAddress?: AddressResolver;
}): Promise<{
  leadId: string;
  customerId: null;
  created: true;
  profiles: { buyer: boolean; seller: boolean };
  savedSearch: "skipped";
  areaWatch: "skipped";
  email: { buyerDigest: false; sellerReport: false };
}> {
  const workspaceId = input.workspaceId.trim();
  if (!workspaceId) throw new Error("Workspace required.");
  const phoneRaw = input.request.phone?.trim() || null;
  if (!phoneRaw) {
    throw new Error("Enter a valid email address or phone number.");
  }
  const parsedPhone = parsePhoneColumnsForWrite(phoneRaw);
  if (!parsedPhone.ok) throw new InvalidContactPhoneError(parsedPhone.error);
  const phoneE164 = parsedPhone.columns.phoneE164;
  if (!phoneE164) throw new InvalidContactPhoneError("Enter a valid phone number.");
  const now = input.now ?? new Date();
  const resolveAddress = input.resolveAddress ?? defaultResolveAddress;
  const sellerQuery = input.request.sellerProperty?.address.trim() || "";
  const resolvedAddress = sellerQuery ? await resolveAddress(sellerQuery) : null;
  const profiles = selectedProfiles(input.request);
  const classification = finalizeWritableLeadClassification({
    isBuyer: profiles.buyer,
    isSeller: profiles.seller,
  });
  const buyerSearch = input.request.buyerSearch;

  let created: { leadId: string };
  try {
    created = await prisma.$transaction(async (tx) => {
      for (const key of advisoryLockKeys(workspaceId, null, phoneE164)) {
        await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${key}))`;
      }
      const matches = await duplicateMatches(tx, workspaceId, phoneE164);
      if (matches.length > 0) throw new LeadAlreadyExistsError(matches);

      const lead = await tx.lead.create({
        data: {
          workspaceId,
          organizationId: input.organizationId,
          customerId: null,
          assignedAgentId: input.agentId,
          source:
            input.request.manualSource === "Open House" ? "OPEN_HOUSE" : "OTHER",
          notes: input.request.notes?.trim() || null,
          isBuyer: classification.isBuyer,
          isSeller: classification.isSeller,
          intent: classification.intent,
          score: 10,
          contactConsentAt: input.request.consent ? now : null,
          prospectName: input.request.name.trim(),
          prospectPhone: parsedPhone.columns.phone ?? phoneRaw,
          prospectPhoneE164: phoneE164,
          prospectHomeAddress: resolvedAddress?.formatted || sellerQuery || null,
          captureContext: {
            manualProspect: true,
            ...(buyerSearch ? { manualBuyerSearch: buyerSearch } : {}),
          },
        },
        select: { id: true },
      });

      await tx.leadActivity.create({
        data: {
          leadId: lead.id,
          userId: input.agentId,
          type: "created",
          body: `${
            classification.isSeller
              ? classification.isBuyer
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

      return { leadId: lead.id };
    });
  } catch (error) {
    if (error instanceof LeadAlreadyExistsError) throw error;
    if (isUniqueViolation(error)) {
      const existing = await prisma.lead.findFirst({
        where: { workspaceId, prospectPhoneE164: phoneE164 },
        select: { id: true, assignedAgentId: true },
      });
      throw new LeadAlreadyExistsError([
        {
          field: "phone",
          leadId: existing?.id ?? "",
          assignedAgentId: existing?.assignedAgentId ?? null,
        },
      ]);
    }
    throw error;
  }

  await createCallNewLeadTask({
    leadId: created.leadId,
    assigneeId: input.agentId,
    organizationId: input.organizationId,
    createdById: input.agentId,
  });

  return {
    leadId: created.leadId,
    customerId: null,
    created: true,
    profiles: {
      buyer: classification.isBuyer,
      seller: classification.isSeller,
    },
    savedSearch: "skipped",
    areaWatch: "skipped",
    email: { buyerDigest: false, sellerReport: false },
  };
}
