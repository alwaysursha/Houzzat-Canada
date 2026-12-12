/**
 * V2 Looking For loader. Auth is hostname → workspace → ACTIVE
 * member → canAccessLead. Uses the same canonical loadBuyerIntent
 * assembler as mobile lead engagement (saved searches + 45-day browse).
 * Prefers BuyerConfirmedPreference when present for Looking For copy.
 * Qualification also upserts a SavedSearch (digests / homepage) separately.
 * Does not load timeline, emails, or rail counts.
 */
import type { AgentOrgContext } from "@/lib/agent";
import { loadBuyerIntent } from "@/lib/agent/buyer-intent";
import { v2CanAccessLead } from "@/lib/agent/lead-profile-v2/access";
import {
  V2_ENGAGEMENT_MATCHBOARD_CANDIDATE_TAKE,
  toV2BuyerIntentSavedSearchInput,
} from "@/lib/agent/lead-profile-v2/engagement-overview-query";
import {
  toV2LookingForPanel,
  v2SavedSearchLabel,
} from "@/lib/agent/lead-profile-v2/looking-for-query";
import type { LeadProfileV2LookingForPanel } from "@/lib/agent/lead-profile-v2/types";
import { prisma } from "@/lib/prisma";

export const V2_LOOKING_FOR_ACCESS_SELECT = {
  id: true,
  organizationId: true,
  workspaceId: true,
  assignedAgentId: true,
  customerId: true,
  captureContext: true,
  prospectName: true,
  customer: { select: { name: true } },
} as const;

/** Same columns loadBuyerIntent + saved-search label need. */
export const V2_LOOKING_FOR_PRIMARY_SEARCH_SELECT = {
  name: true,
  query: true,
} as const;

const LOOKING_FOR_SEARCH_ORDER_BY = [
  { isHomepageActive: "desc" as const },
  { isPrimary: "desc" as const },
  { updatedAt: "desc" as const },
];

function manualBuyerSearch(capture: unknown): {
  label: string;
  search: { name: string; query: Record<string, unknown> };
} | null {
  if (!capture || typeof capture !== "object" || Array.isArray(capture)) return null;
  const search = (capture as { manualBuyerSearch?: unknown }).manualBuyerSearch;
  if (!search || typeof search !== "object" || Array.isArray(search)) return null;
  const row = search as {
    cities?: unknown;
    minPrice?: unknown;
    maxPrice?: unknown;
    minBeds?: unknown;
    propertyTypes?: unknown;
    transactionType?: unknown;
  };
  const cities = Array.isArray(row.cities)
    ? row.cities.filter((city): city is string => typeof city === "string" && city.trim().length > 0)
    : [];
  const minPrice = typeof row.minPrice === "number" ? row.minPrice : null;
  const maxPrice = typeof row.maxPrice === "number" ? row.maxPrice : null;
  const minBeds = typeof row.minBeds === "number" ? row.minBeds : null;
  if (!cities.length && minPrice == null && maxPrice == null && minBeds == null) {
    return null;
  }
  const bits = [
    cities[0] ?? null,
    maxPrice != null ? `Up to $${maxPrice.toLocaleString("en-CA")}` : null,
    minBeds != null ? `${minBeds}+ beds` : null,
  ].filter(Boolean);
  return {
    label: bits.join(" · ") || "Manual criteria",
    search: {
      name: "Manual criteria",
      query: {
        city: cities[0],
        cities,
        priceMin: minPrice,
        priceMax: maxPrice,
        bedsMin: minBeds,
        propertyTypes: Array.isArray(row.propertyTypes) ? row.propertyTypes : undefined,
        transactionType: typeof row.transactionType === "string" ? row.transactionType : undefined,
      },
    },
  };
}

if (V2_ENGAGEMENT_MATCHBOARD_CANDIDATE_TAKE !== 10) {
  throw new Error(
    "Looking For saved-search take drifted from mobile/engagement take 10",
  );
}

export async function loadLeadProfileV2LookingFor(
  ctx: AgentOrgContext,
  leadId: string,
): Promise<LeadProfileV2LookingForPanel | null> {
  const lead = await prisma.lead.findUnique({
    where: { id: leadId },
    select: V2_LOOKING_FOR_ACCESS_SELECT,
  });
  if (!lead || !v2CanAccessLead(ctx, lead)) return null;

  if (!lead.customerId) {
    const manual = manualBuyerSearch(lead.captureContext);
    if (!manual) {
      return toV2LookingForPanel(
        await loadBuyerIntent({
          customerId: null,
          customerName: lead.prospectName,
        }),
        null,
      );
    }
    const panel = await loadBuyerIntent({
      customerId: null,
      customerName: lead.prospectName,
      savedSearches: [manual.search],
    });
    return toV2LookingForPanel(panel, manual.label);
  }

  const confirmed = await prisma.buyerConfirmedPreference.findUnique({
    where: { userId: lead.customerId },
  });

  if (confirmed) {
    const cities = confirmed.cities ?? [];
    const priceMax = confirmed.maxPrice;
    const priceLabel =
      priceMax != null
        ? priceMax >= 1_000_000 && priceMax % 100_000 === 0
          ? `Up to $${priceMax / 1_000_000}M — Confirmed`
          : `Up to $${priceMax.toLocaleString("en-CA")} — Confirmed`
        : "Confirmed preference";
    const bits = [
      cities[0] ?? null,
      priceLabel,
      confirmed.minBeds != null ? `${confirmed.minBeds}+ beds` : null,
    ].filter(Boolean);
    const panel = await loadBuyerIntent({
      customerId: lead.customerId,
      customerName: lead.customer?.name ?? null,
      savedSearches: [
        {
          name: "Confirmed preference",
          query: {
            city: cities[0],
            cities,
            priceMin: confirmed.minPrice,
            priceMax: confirmed.maxPrice,
            bedsMin: confirmed.minBeds,
            propertyTypes: confirmed.propertyTypes,
            transactionType: confirmed.transactionType,
          },
        },
      ],
    });
    return toV2LookingForPanel(panel, bits.join(" · ") || "Confirmed preference");
  }

  const searches = await prisma.savedSearch.findMany({
    where: { userId: lead.customerId },
    orderBy: LOOKING_FOR_SEARCH_ORDER_BY,
    take: V2_ENGAGEMENT_MATCHBOARD_CANDIDATE_TAKE,
    select: V2_LOOKING_FOR_PRIMARY_SEARCH_SELECT,
  });

  const buyerIntent = await loadBuyerIntent({
    customerId: lead.customerId,
    customerName: lead.customer?.name ?? null,
    savedSearches: toV2BuyerIntentSavedSearchInput(searches),
  });

  const labelSearch = searches[0];
  return toV2LookingForPanel(
    buyerIntent,
    labelSearch ? v2SavedSearchLabel(labelSearch) : null,
  );
}
