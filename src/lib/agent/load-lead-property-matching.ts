/**
 * Lead Profile Smart Property Matching loader.
 * Reuses loadBuyerIntent + BuyerConfirmedPreference. Bounded entitled MLS query.
 */

import type { Prisma, PropertyType } from "@prisma/client";
import type { AgentOrgContext } from "@/lib/agent";
import { loadBuyerIntent } from "@/lib/agent/buyer-intent";
import { canUseCustomerScopedSignals } from "@/lib/agent/lead-intelligence";
import { v2CanAccessLead } from "@/lib/agent/lead-profile-v2/access";
import {
  PROPERTY_MATCH_CANDIDATE_TAKE,
  hasScorableMatchPreferences,
  inferObservedMinimums,
  mergeBuyerMatchPreferences,
  rankPropertyMatches,
  scorePropertyMatch,
  type ConfirmedBuyerPreferences,
  type ListingMatchInput,
  type ObservedListingBehaviour,
} from "@/lib/agent/property-matching";
import {
  EMPTY_PURCHASE_INTENT_SIGNALS,
  scorePurchaseIntent,
} from "@/lib/agent/purchase-intent";
import { listingPath } from "@/lib/listings/listing-path";
import { prisma } from "@/lib/prisma";
import { userIsTechnicalStaff } from "@/lib/technical-support/credentials";
import {
  buildPrismaEntitledInventoryWhere,
  resolveWorkspaceListingEntitlement,
} from "@/lib/tenancy/listing-entitlement";

const VIEW_WINDOW_MS = 45 * 24 * 60 * 60 * 1000;
const VIEW_TAKE = 40;
const SAVE_TAKE = 24;

export type LeadPropertyMatchCard = {
  mlsNumber: string;
  href: string;
  addressLine: string;
  city: string;
  community: string | null;
  listPrice: number | null;
  beds: number | null;
  baths: number | null;
  parkingSpaces: number | null;
  propertyType: string;
  transactionType: string;
  photoUrl: string | null;
  score: number;
  reasons: Array<{ key: string; label: string; origin: string }>;
  mismatches: Array<{ key: string; label: string; origin: string }>;
  engagement: {
    views: number;
    saved: boolean;
    lastViewedAt: string | null;
  };
};

export type LeadPropertyMatchingPanel = {
  excluded: boolean;
  insufficientPreferences: boolean;
  intent: ReturnType<typeof scorePurchaseIntent>;
  preferences: ReturnType<typeof mergeBuyerMatchPreferences>;
  matches: LeadPropertyMatchCard[];
  engagementHistory: Array<{
    mlsNumber: string;
    label: string;
    views: number;
    saved: boolean;
    lastViewedAt: string | null;
  }>;
  recommendedAction: string;
  readOnly: boolean;
};

const listingSelect = {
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
  unitNumber: true,
  postalCode: true,
  province: true,
  listedAt: true,
  media: {
    orderBy: [{ isPrimary: "desc" as const }, { sortOrder: "asc" as const }],
    take: 1,
    select: { url: true },
  },
};

function toConfirmed(
  row: {
    cities: string[];
    communities: string[];
    propertyTypes: string[];
    minPrice: number | null;
    maxPrice: number | null;
    minBeds: number | null;
    transactionType: string | null;
  } | null,
): ConfirmedBuyerPreferences | null {
  if (!row) return null;
  return {
    cities: row.cities,
    communities: row.communities,
    propertyTypes: row.propertyTypes,
    minPrice: row.minPrice,
    maxPrice: row.maxPrice,
    minBeds: row.minBeds,
    transactionType: row.transactionType,
  };
}

function candidateWhere(
  prefs: ReturnType<typeof mergeBuyerMatchPreferences>,
): Prisma.ListingWhereInput {
  const and: Prisma.ListingWhereInput[] = [{ status: "ACTIVE" }];
  if (prefs.transactionType.value) {
    and.push({ transactionType: prefs.transactionType.value });
  }
  if (prefs.cities.value.length > 0) {
    and.push({
      OR: prefs.cities.value.map((city) => ({
        city: { equals: city, mode: "insensitive" as const },
      })),
    });
  }
  if (prefs.communities.value.length > 0 && prefs.cities.value.length === 0) {
    and.push({
      OR: prefs.communities.value.map((community) => ({
        community: { equals: community, mode: "insensitive" as const },
      })),
    });
  }
  if (prefs.minPrice.value != null || prefs.maxPrice.value != null) {
    and.push({
      listPrice: {
        ...(prefs.minPrice.value != null ? { gte: prefs.minPrice.value } : {}),
        ...(prefs.maxPrice.value != null ? { lte: prefs.maxPrice.value } : {}),
      },
    });
  }
  if (prefs.propertyTypes.value.length > 0) {
    const propertyTypes = prefs.propertyTypes.value.filter(
      (value): value is PropertyType =>
        value === "DETACHED" ||
        value === "SEMI_DETACHED" ||
        value === "TOWNHOUSE" ||
        value === "CONDO_APT" ||
        value === "CONDO_TOWNHOUSE" ||
        value === "MULTIPLEX" ||
        value === "VACANT_LAND" ||
        value === "OFFICE" ||
        value === "RETAIL" ||
        value === "INDUSTRIAL" ||
        value === "MIXED_USE" ||
        value === "OTHER",
    );
    if (propertyTypes.length > 0) {
      and.push({ propertyType: { in: propertyTypes } });
    }
  }
  if (prefs.minBeds.value != null) {
    and.push({ beds: { gte: prefs.minBeds.value } });
  }
  return { AND: and };
}

export async function loadLeadPropertyMatching(
  ctx: AgentOrgContext,
  leadId: string,
): Promise<LeadPropertyMatchingPanel | null> {
  const lead = await prisma.lead.findUnique({
    where: { id: leadId },
    select: {
      id: true,
      organizationId: true,
      workspaceId: true,
      assignedAgentId: true,
      customerId: true,
      listingMls: true,
      inquiryTag: true,
      source: true,
      customer: {
        select: {
          id: true,
          name: true,
          workspaceId: true,
          purchaseTimeframe: true,
          mortgageFinancing: true,
        },
      },
    },
  });
  if (!lead || !v2CanAccessLead(ctx, lead)) return null;

  const readOnly = Boolean(ctx.technicalSupport?.readOnly);
  const customerId = lead.customerId;
  const technicalStaff = customerId
    ? await userIsTechnicalStaff(customerId)
    : false;
  const allowSignals = Boolean(
    customerId &&
      canUseCustomerScopedSignals({
        leadWorkspaceId: lead.workspaceId,
        customerWorkspaceId: lead.customer?.workspaceId,
      }) &&
      !technicalStaff,
  );

  if (!allowSignals || !customerId) {
    const intent = scorePurchaseIntent({
      ...EMPTY_PURCHASE_INTENT_SIGNALS,
      technicalStaff,
    });
    return {
      excluded: technicalStaff,
      insufficientPreferences: true,
      intent,
      preferences: mergeBuyerMatchPreferences({
        confirmed: null,
        inferred: null,
      }),
      matches: [],
      engagementHistory: [],
      recommendedAction: technicalStaff
        ? "Technical Staff identities are excluded from matching."
        : "Link a customer account in this workspace to score matches.",
      readOnly,
    };
  }

  const since = new Date(Date.now() - VIEW_WINDOW_MS);
  const [confirmed, buyerIntent, views, saves, viewing] = await Promise.all([
    prisma.buyerConfirmedPreference.findUnique({
      where: { userId: customerId },
    }),
    loadBuyerIntent({
      customerId,
      customerName: lead.customer?.name ?? null,
    }),
    prisma.listingView.findMany({
      where: { userId: customerId, createdAt: { gte: since } },
      orderBy: { createdAt: "desc" },
      take: VIEW_TAKE,
      select: { mlsNumber: true, createdAt: true },
    }),
    prisma.savedListing.findMany({
      where: { userId: customerId },
      orderBy: { createdAt: "desc" },
      take: SAVE_TAKE,
      select: { mlsNumber: true, createdAt: true },
    }),
    prisma.appointment.findFirst({
      where: {
        leadId: lead.id,
        type: { in: ["SHOWING", "VIRTUAL_VIEWING"] },
      },
      select: { id: true },
    }),
  ]);

  const viewCounts = new Map<string, { views: number; lastViewedAt: Date }>();
  for (const row of views) {
    const current = viewCounts.get(row.mlsNumber);
    if (!current) {
      viewCounts.set(row.mlsNumber, { views: 1, lastViewedAt: row.createdAt });
    } else {
      current.views += 1;
    }
  }
  const savedSet = new Set(saves.map((row) => row.mlsNumber));
  const interestMls = [
    ...new Set([...viewCounts.keys(), ...savedSet]),
  ].slice(0, 24);

  const observedListings =
    interestMls.length > 0
      ? await prisma.listing.findMany({
          where: { mlsNumber: { in: interestMls } },
          select: { mlsNumber: true, baths: true, parkingSpaces: true },
        })
      : [];
  const observedMins = inferObservedMinimums(observedListings);
  const observed: ObservedListingBehaviour = {
    viewedMls: [...viewCounts.keys()],
    savedMls: [...savedSet],
    repeatViewMls: [...viewCounts.entries()]
      .filter(([, value]) => value.views >= 2)
      .map(([mls]) => mls),
    inferredMinBaths: observedMins.inferredMinBaths,
    inferredMinParking: observedMins.inferredMinParking,
  };

  const prefs = mergeBuyerMatchPreferences({
    confirmed: toConfirmed(confirmed),
    inferred: buyerIntent.criteria,
    observed,
  });

  const lastView = views[0]?.createdAt ?? null;
  const intent = scorePurchaseIntent({
    searchCount: buyerIntent.criteria.searchCount,
    recentActivity: Boolean(
      lastView && Date.now() - lastView.getTime() <= 7 * 24 * 60 * 60 * 1000,
    ),
    repeatViews: observed.repeatViewMls.length,
    savedListings: saves.length,
    viewingRequest: Boolean(
      viewing ||
        lead.source === "SHOWING_REQUEST" ||
        lead.inquiryTag === "VIEWING",
    ),
    confirmedPreferences: Boolean(confirmed),
    purchaseTimeframe: lead.customer?.purchaseTimeframe ?? null,
    mortgageFinancing: lead.customer?.mortgageFinancing ?? null,
    reactivated: false,
    propertySpecificInterest: observed.repeatViewMls.length > 0,
    technicalStaff: false,
  });

  const engagementHistory = interestMls.slice(0, 8).map((mlsNumber) => {
    const view = viewCounts.get(mlsNumber);
    return {
      mlsNumber,
      label: mlsNumber,
      views: view?.views ?? 0,
      saved: savedSet.has(mlsNumber),
      lastViewedAt: view?.lastViewedAt.toISOString() ?? null,
    };
  });

  if (!hasScorableMatchPreferences(prefs) || !ctx.workspaceId) {
    return {
      excluded: false,
      insufficientPreferences: true,
      intent,
      preferences: prefs,
      matches: [],
      engagementHistory,
      recommendedAction: intent.recommendedAction,
      readOnly,
    };
  }

  const entitlement = await resolveWorkspaceListingEntitlement({
    trustedWorkspaceId: ctx.workspaceId,
  });
  const inventory = buildPrismaEntitledInventoryWhere({
    entitlement,
    dataSource: "mls",
    statuses: ["ACTIVE"],
  });
  if (inventory.kind === "empty") {
    return {
      excluded: false,
      insufficientPreferences: false,
      intent,
      preferences: prefs,
      matches: [],
      engagementHistory,
      recommendedAction:
        "This workspace has no entitled MLS inventory for matching.",
      readOnly,
    };
  }

  const candidates = await prisma.listing.findMany({
    where: {
      AND: [inventory.where, candidateWhere(prefs)],
    },
    orderBy: { listedAt: "desc" },
    take: PROPERTY_MATCH_CANDIDATE_TAKE,
    select: listingSelect,
  });

  const ranked = rankPropertyMatches(
    candidates.map((listing) =>
      scorePropertyMatch({
        listing: listing as ListingMatchInput,
        prefs,
        observed,
      }),
    ),
  );
  const byMls = new Map(candidates.map((row) => [row.mlsNumber, row]));
  const matches: LeadPropertyMatchCard[] = ranked.flatMap((row) => {
    const listing = byMls.get(row.mlsNumber);
    if (!listing) return [];
    const view = viewCounts.get(listing.mlsNumber);
    return [
      {
        mlsNumber: listing.mlsNumber,
        href: listingPath(listing),
        addressLine: listing.addressLine,
        city: listing.city,
        community: listing.community,
        listPrice: listing.listPrice,
        beds: listing.beds,
        baths: listing.baths,
        parkingSpaces: listing.parkingSpaces,
        propertyType: listing.propertyType,
        transactionType: listing.transactionType,
        photoUrl: listing.media[0]?.url ?? null,
        score: row.score,
        reasons: row.reasons,
        mismatches: row.mismatches,
        engagement: {
          views: view?.views ?? 0,
          saved: savedSet.has(listing.mlsNumber),
          lastViewedAt: view?.lastViewedAt.toISOString() ?? null,
        },
      },
    ];
  });

  return {
    excluded: false,
    insufficientPreferences: false,
    intent,
    preferences: prefs,
    matches,
    engagementHistory,
    recommendedAction:
      matches[0] != null
        ? `Review ${matches[0].addressLine} and share it if the buyer is ready.`
        : intent.recommendedAction,
    readOnly,
  };
}
