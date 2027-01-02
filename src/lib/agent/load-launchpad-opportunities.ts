/**
 * Bounded Launchpad Intelligent Opportunities.
 * Does not replace Lead Intelligence ranking or scan full inventory.
 */

import type { AgentOrgContext } from "@/lib/agent";
import { loadBuyerIntent } from "@/lib/agent/buyer-intent";
import { computeHotnessMap } from "@/lib/agent/hotness";
import { canUseCustomerScopedSignals } from "@/lib/agent/lead-intelligence";
import {
  OPPORTUNITY_TAKE,
  suppressDuplicateOpportunities,
  type LeadOpportunity,
} from "@/lib/agent/lead-opportunities";
import {
  PROPERTY_MATCH_HIGH_MIN,
  hasScorableMatchPreferences,
  mergeBuyerMatchPreferences,
  scorePropertyMatch,
  type ListingMatchInput,
} from "@/lib/agent/property-matching";
import {
  PURCHASE_INTENT_HIGH_MIN,
  scorePurchaseIntent,
} from "@/lib/agent/purchase-intent";
import { leadWhereForDesk } from "@/lib/crm-read-scope";
import { isPriceChangeEvent } from "@/lib/listings/history-rows";
import { prisma } from "@/lib/prisma";
import {
  buildPrismaEntitledInventoryWhere,
  resolveWorkspaceListingEntitlement,
} from "@/lib/tenancy/listing-entitlement";

const LEAD_TAKE = 24;
const LISTING_TAKE = 24;
const VIEW_TAKE = 80;
const NEW_LISTING_MS = 7 * 24 * 60 * 60 * 1000;
const PRICE_WINDOW_MS = 14 * 24 * 60 * 60 * 1000;

function leadName(lead: {
  prospectName: string | null;
  customer: { name: string | null; email: string | null } | null;
}): string {
  return (
    lead.customer?.name?.trim() ||
    lead.prospectName?.trim() ||
    lead.customer?.email?.trim() ||
    "Lead"
  );
}

export async function loadLaunchpadOpportunities(input: {
  ctx?: AgentOrgContext;
  focusAgentId: string | null;
  workspaceId?: string;
}): Promise<LeadOpportunity[]> {
  const workspaceId = input.workspaceId ?? input.ctx?.workspaceId ?? null;
  if (!workspaceId) return [];

  const leads = await prisma.lead.findMany({
    where: {
      ...(input.ctx
        ? leadWhereForDesk(input.ctx, input.focusAgentId)
        : { workspaceId }),
      customerId: { not: null },
      status: { notIn: ["UNSUBSCRIBED", "PAST_CLIENT"] },
    },
    orderBy: { updatedAt: "desc" },
    take: LEAD_TAKE,
    select: {
      id: true,
      workspaceId: true,
      customerId: true,
      assignedAgentId: true,
      status: true,
      score: true,
      createdAt: true,
      firstRespondedAt: true,
      source: true,
      inquiryTag: true,
      intent: true,
      isBuyer: true,
      isSeller: true,
      listingMls: true,
      prospectName: true,
      customer: {
        select: {
          name: true,
          email: true,
          workspaceId: true,
          purchaseTimeframe: true,
          mortgageFinancing: true,
        },
      },
    },
  });
  if (leads.length === 0) return [];

  const customerIds = [
    ...new Set(
      leads
        .map((lead) => lead.customerId)
        .filter((id): id is string => Boolean(id)),
    ),
  ];
  const staffRows = await prisma.technicalStaff.findMany({
    where: { userId: { in: customerIds } },
    select: { userId: true },
  });
  const staffIds = new Set(staffRows.map((row) => row.userId));

  const eligible = leads.filter((lead) => {
    if (!lead.customerId || staffIds.has(lead.customerId)) return false;
    return canUseCustomerScopedSignals({
      leadWorkspaceId: lead.workspaceId,
      customerWorkspaceId: lead.customer?.workspaceId,
    });
  });
  if (eligible.length === 0) return [];

  const eligibleCustomerIds = eligible
    .map((lead) => lead.customerId)
    .filter((id): id is string => Boolean(id));

  const entitlement = await resolveWorkspaceListingEntitlement({
    trustedWorkspaceId: workspaceId,
  });
  const inventory = buildPrismaEntitledInventoryWhere({
    entitlement,
    dataSource: "mls",
    statuses: ["ACTIVE"],
  });

  const sinceNew = new Date(Date.now() - NEW_LISTING_MS);
  const sincePrice = new Date(Date.now() - PRICE_WINDOW_MS);

  const [confirmedRows, views, saves, hotMap, viewings] = await Promise.all([
    prisma.buyerConfirmedPreference.findMany({
      where: { userId: { in: eligibleCustomerIds } },
    }),
    prisma.listingView.findMany({
      where: { userId: { in: eligibleCustomerIds } },
      orderBy: { createdAt: "desc" },
      take: VIEW_TAKE,
      select: { userId: true, mlsNumber: true, createdAt: true },
    }),
    prisma.savedListing.findMany({
      where: { userId: { in: eligibleCustomerIds } },
      orderBy: { createdAt: "desc" },
      take: VIEW_TAKE,
      select: { userId: true, mlsNumber: true, createdAt: true },
    }),
    computeHotnessMap(
      eligible.map((lead) => ({
        id: lead.id,
        customerId: lead.customerId,
        status: lead.status,
        score: lead.score,
        createdAt: lead.createdAt,
        firstRespondedAt: lead.firstRespondedAt,
        workspaceId: lead.workspaceId,
        source: lead.source,
        inquiryTag: lead.inquiryTag,
        intent: lead.intent,
        isBuyer: lead.isBuyer,
        isSeller: lead.isSeller,
      })),
    ),
    prisma.appointment.findMany({
      where: {
        leadId: { in: eligible.map((lead) => lead.id) },
        type: { in: ["SHOWING", "VIRTUAL_VIEWING"] },
        status: "REQUESTED",
      },
      orderBy: { createdAt: "desc" },
      take: 12,
      select: {
        id: true,
        leadId: true,
        listingMls: true,
        createdAt: true,
      },
    }),
  ]);

  const confirmedByUser = new Map(
    confirmedRows.map((row) => [row.userId, row]),
  );
  const viewsByUser = new Map<string, typeof views>();
  for (const row of views) {
    if (!row.userId) continue;
    const list = viewsByUser.get(row.userId) ?? [];
    list.push(row);
    viewsByUser.set(row.userId, list);
  }
  const savesByUser = new Map<string, typeof saves>();
  for (const row of saves) {
    const list = savesByUser.get(row.userId) ?? [];
    list.push(row);
    savesByUser.set(row.userId, list);
  }

  const interestMls = [
    ...new Set([
      ...views.map((row) => row.mlsNumber),
      ...saves.map((row) => row.mlsNumber),
    ]),
  ].slice(0, 40);

  const [newListings, interestListings] = await Promise.all([
    inventory.kind === "empty"
      ? Promise.resolve([])
      : prisma.listing.findMany({
          where: {
            AND: [inventory.where, { status: "ACTIVE", listedAt: { gte: sinceNew } }],
          },
          orderBy: { listedAt: "desc" },
          take: LISTING_TAKE,
          select: {
            id: true,
            mlsNumber: true,
            status: true,
            transactionType: true,
            propertyType: true,
            listPrice: true,
            beds: true,
            baths: true,
            parkingSpaces: true,
            city: true,
            community: true,
            addressLine: true,
            listedAt: true,
          },
        }),
    interestMls.length === 0 || inventory.kind === "empty"
      ? Promise.resolve([])
      : prisma.listing.findMany({
          where: {
            AND: [
              inventory.where,
              { status: "ACTIVE", mlsNumber: { in: interestMls } },
            ],
          },
          take: 40,
          select: {
            id: true,
            mlsNumber: true,
            addressLine: true,
            city: true,
            listPrice: true,
            history: {
              where: {
                OR: [
                  { lastUpdatedAt: { gte: sincePrice } },
                  { contractDate: { gte: sincePrice } },
                ],
              },
              orderBy: { contractDate: "desc" },
              take: 4,
              select: {
                event: true,
                price: true,
                originalPrice: true,
                contractDate: true,
                lastUpdatedAt: true,
              },
            },
          },
        }),
  ]);

  const opportunities: LeadOpportunity[] = [];
  const inferredByCustomer = new Map(
    await Promise.all(
      eligible.map(async (lead) => {
        const customerId = lead.customerId;
        if (!customerId) return [customerId, null] as const;
        const snapshot = await loadBuyerIntent({
          customerId,
          customerName: lead.customer?.name ?? null,
        });
        return [customerId, snapshot] as const;
      }),
    ),
  );

  for (const lead of eligible) {
    const customerId = lead.customerId;
    if (!customerId) continue;
    const name = leadName(lead);
    const confirmed = confirmedByUser.get(customerId) ?? null;
    const buyerIntent = inferredByCustomer.get(customerId);
    if (!buyerIntent) continue;
    const prefs = mergeBuyerMatchPreferences({
      confirmed: confirmed
        ? {
            cities: confirmed.cities,
            communities: confirmed.communities,
            propertyTypes: confirmed.propertyTypes,
            minPrice: confirmed.minPrice,
            maxPrice: confirmed.maxPrice,
            minBeds: confirmed.minBeds,
            transactionType: confirmed.transactionType,
          }
        : null,
      inferred: buyerIntent.criteria,
    });
    const userViews = viewsByUser.get(customerId) ?? [];
    const userSaves = savesByUser.get(customerId) ?? [];
    const viewCounts = new Map<string, number>();
    for (const row of userViews) {
      viewCounts.set(row.mlsNumber, (viewCounts.get(row.mlsNumber) ?? 0) + 1);
    }
    const hot = hotMap.get(lead.id);
    const intent = scorePurchaseIntent({
      searchCount: buyerIntent.criteria.searchCount,
      recentActivity: Boolean(userViews[0]),
      repeatViews: [...viewCounts.values()].filter((count) => count >= 2).length,
      savedListings: userSaves.length,
      viewingRequest:
        lead.source === "SHOWING_REQUEST" || lead.inquiryTag === "VIEWING",
      confirmedPreferences: Boolean(confirmed),
      purchaseTimeframe: lead.customer?.purchaseTimeframe ?? null,
      mortgageFinancing: lead.customer?.mortgageFinancing ?? null,
      reactivated: Boolean(hot?.reactivated),
      propertySpecificInterest: [...viewCounts.values()].some((count) => count >= 2),
      technicalStaff: false,
    });

    if (hasScorableMatchPreferences(prefs)) {
      for (const listing of newListings) {
        const match = scorePropertyMatch({
          listing: listing as ListingMatchInput,
          prefs,
        });
        if (!match.eligible || match.hardFailed) continue;
        if (match.score < PROPERTY_MATCH_HIGH_MIN) continue;
        opportunities.push({
          id: `NEW_HIGH_MATCH:${lead.id}:${listing.mlsNumber}`,
          kind: "NEW_HIGH_MATCH",
          leadId: lead.id,
          leadName: name,
          mlsNumber: listing.mlsNumber,
          propertyLabel: `${listing.addressLine}, ${listing.city}`,
          reason: `New listing scores ${match.score}/100 against this buyer's preferences.`,
          recencyAt: listing.listedAt.toISOString(),
          recommendedAction: "Review the match and share it if the buyer is ready.",
          matchScore: match.score,
          intentScore: intent.score,
        });
      }
    }

    for (const listing of interestListings) {
      const interested =
        viewCounts.has(listing.mlsNumber) ||
        userSaves.some((row) => row.mlsNumber === listing.mlsNumber);
      if (!interested) continue;
      const reduction = listing.history.find(
        (row) =>
          isPriceChangeEvent(row.event) &&
          row.price != null &&
          row.originalPrice != null &&
          row.price < row.originalPrice,
      );
      if (!reduction || reduction.price == null || reduction.originalPrice == null) {
        continue;
      }
      const recency = reduction.lastUpdatedAt ?? reduction.contractDate;
      opportunities.push({
        id: `PRICE_REDUCTION:${lead.id}:${listing.mlsNumber}`,
        kind: "PRICE_REDUCTION",
        leadId: lead.id,
        leadName: name,
        mlsNumber: listing.mlsNumber,
        propertyLabel: `${listing.addressLine}, ${listing.city}`,
        reason: `Price reduced from $${reduction.originalPrice.toLocaleString("en-CA")} to $${reduction.price.toLocaleString("en-CA")}.`,
        recencyAt: recency.toISOString(),
        recommendedAction: "Tell the buyer about the price reduction.",
        matchScore: null,
        intentScore: intent.score,
      });
    }

    if (
      hot?.reactivated &&
      intent.score != null &&
      intent.score >= PURCHASE_INTENT_HIGH_MIN
    ) {
      opportunities.push({
        id: `REACTIVATED_HIGH_INTENT:${lead.id}:`,
        kind: "REACTIVATED_HIGH_INTENT",
        leadId: lead.id,
        leadName: name,
        mlsNumber: null,
        propertyLabel: null,
        reason: "High-intent buyer returned after a quiet period.",
        recencyAt:
          userViews[0]?.createdAt.toISOString() ?? new Date().toISOString(),
        recommendedAction: "Reach out while purchase intent is back.",
        matchScore: null,
        intentScore: intent.score,
      });
    }

    for (const [mlsNumber, count] of viewCounts) {
      if (count < 2) continue;
      const listing = interestListings.find((row) => row.mlsNumber === mlsNumber);
      opportunities.push({
        id: `REPEAT_INTEREST:${lead.id}:${mlsNumber}`,
        kind: "REPEAT_INTEREST",
        leadId: lead.id,
        leadName: name,
        mlsNumber,
        propertyLabel: listing
          ? `${listing.addressLine}, ${listing.city}`
          : mlsNumber,
        reason: `Buyer viewed this property ${count} times.`,
        recencyAt: userViews.find((row) => row.mlsNumber === mlsNumber)?.createdAt.toISOString() ??
          new Date().toISOString(),
        recommendedAction: "Follow up on this specific property.",
        matchScore: null,
        intentScore: intent.score,
      });
    }
  }

  const leadById = new Map(eligible.map((lead) => [lead.id, lead]));
  for (const viewing of viewings) {
    if (!viewing.leadId) continue;
    const lead = leadById.get(viewing.leadId);
    if (!lead) continue;
    opportunities.push({
      id: `VIEWING_FOLLOW_UP:${lead.id}:${viewing.listingMls ?? viewing.id}`,
      kind: "VIEWING_FOLLOW_UP",
      leadId: lead.id,
      leadName: leadName(lead),
      mlsNumber: viewing.listingMls,
      propertyLabel: viewing.listingMls,
      reason: "Verified viewing request is waiting.",
      recencyAt: viewing.createdAt.toISOString(),
      recommendedAction: "Plan the viewing and confirm availability.",
      matchScore: null,
      intentScore: null,
    });
  }

  return suppressDuplicateOpportunities(opportunities, OPPORTUNITY_TAKE);
}

export async function loadWorkspaceMatchingOpportunities(
  workspaceId: string,
): Promise<LeadOpportunity[]> {
  return loadLaunchpadOpportunities({
    workspaceId,
    focusAgentId: null,
  });
}
