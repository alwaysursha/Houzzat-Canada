import {
  canonicalServiceArea,
  expandServiceAreasToCities,
  feedCitiesForMarkets,
} from "@/lib/agent/service-areas";
import { loadAgentServiceAreas } from "@/lib/agent/service-areas-store";
import {
  filterListingCardsForAgentEntitlement,
  type AgentPropertyEntitlementContext,
} from "@/lib/agent/properties/entitlement";
import {
  browseStatusesForSearch,
  isClosedBrowseStatus,
  searchStatusCompatibleWithTransaction,
} from "@/lib/listings/browse-status";
import { parseListingSearchQueryParams } from "@/lib/listings/parse-search-query-params";
import {
  findFeedListings,
  findListingsByMlsPrefix,
  findListingsByPreciseAddress,
  normalizeExactMlsTokens,
  normalizeMlsPrefix,
} from "@/lib/listings/precise-property-search";
import { getListingProvider } from "@/lib/listings/provider";
import type { ListingCard } from "@/lib/listings/types";
import { enrichListingCardForMobile } from "@/lib/mobile/v2/build-property-detail";
import { prisma } from "@/lib/prisma";
import { enrichTourStops } from "@/lib/route-planner/server";

const MAX_LIMIT = 60;

export type AgentPropertySearchResult = {
  listings: ReturnType<typeof enrichListingCardForMobile<ListingCard>>[];
  notFound: string[];
  total: number;
  nextCursor: string | null;
  limit: number;
  serviceAreaSource?: string;
};

function enrichCards(cards: ListingCard[]) {
  return cards.map((card) => enrichListingCardForMobile(card));
}

export async function searchAgentProperties(input: {
  request: Request;
  userId: string;
  workspaceId: string;
  entitlement: AgentPropertyEntitlementContext;
}): Promise<AgentPropertySearchResult> {
  const url = new URL(input.request.url);
  const mode = url.searchParams.get("mode");

  if (mode === "feed") {
    const markets = await loadAgentServiceAreas(
      prisma,
      input.userId,
      input.workspaceId,
    );
    const feed = feedCitiesForMarkets(markets);
    const params = parseListingSearchQueryParams(url.searchParams, {
      defaultLimit: 60,
      includeMapBounds: false,
    });
    const explicitCities = params.cities?.filter((city) => city.trim()) ?? [];
    const cities = explicitCities.length > 0 ? explicitCities : feed.cities;
    const transaction =
      params.transactionType === "SALE" || params.transactionType === "LEASE"
        ? params.transactionType
        : "SALE";
    const requestedStatus = params.statuses?.[0] ?? params.status ?? null;
    if (!searchStatusCompatibleWithTransaction(transaction, requestedStatus)) {
      return {
        listings: [],
        notFound: [],
        total: 0,
        nextCursor: null,
        limit: Math.min(params.limit ?? 60, MAX_LIMIT),
        serviceAreaSource: explicitCities.length > 0 ? "filter" : feed.source,
      };
    }
    const cards = await findFeedListings({
      cities,
      transactionType: transaction,
      statuses: browseStatusesForSearch({
        status: requestedStatus,
        transactionType: transaction,
      }),
      limit: Math.min(params.limit ?? 60, MAX_LIMIT),
      minPrice: params.minPrice,
      maxPrice: params.maxPrice,
      minBeds: params.minBeds,
      minBaths: params.minBaths,
      propertyTypes: params.propertyTypes,
    });
    const entitled = await filterListingCardsForAgentEntitlement(
      cards,
      input.entitlement,
    );
    const listings = enrichCards(entitled);
    return {
      listings,
      notFound: [],
      total: listings.length,
      nextCursor: null,
      limit: Math.min(params.limit ?? 60, MAX_LIMIT),
      serviceAreaSource: explicitCities.length > 0 ? "filter" : feed.source,
    };
  }

  const mlsParam = url.searchParams.get("mls");
  const qParam = url.searchParams.get("q")?.trim() ?? "";

  if (mode === "prefix") {
    const prefix = normalizeMlsPrefix(mlsParam ?? qParam);
    const cards = prefix ? await findListingsByMlsPrefix(prefix) : [];
    const entitled = await filterListingCardsForAgentEntitlement(
      cards,
      input.entitlement,
    );
    const listings = enrichCards(entitled);
    return {
      listings,
      notFound: [],
      total: listings.length,
      nextCursor: null,
      limit: listings.length,
    };
  }

  if (mode === "exact" || (mlsParam?.trim() && mode !== "address")) {
    const wanted = normalizeExactMlsTokens(mlsParam ?? "");
    const cards = await enrichTourStops(wanted);
    const byUpper = new Map(
      [...cards.entries()].map(([mls, card]) => [mls.toUpperCase(), card]),
    );
    const foundCards = wanted.flatMap((mls) => {
      const card = byUpper.get(mls);
      return card ? [card] : [];
    });
    const entitled = await filterListingCardsForAgentEntitlement(
      foundCards,
      input.entitlement,
    );
    const listings = enrichCards(entitled);
    const found = new Set(listings.map((item) => item.mlsNumber.toUpperCase()));
    return {
      listings,
      notFound: wanted.filter((mls) => !found.has(mls)),
      total: listings.length,
      nextCursor: null,
      limit: wanted.length,
    };
  }

  if (mode === "address" || (qParam.length >= 3 && !mode)) {
    const transactionRaw = url.searchParams.get("transactionType");
    const transaction =
      transactionRaw === "SALE" || transactionRaw === "LEASE"
        ? transactionRaw
        : null;
    const status = url.searchParams.get("status");
    const area = /\d/.test(qParam) ? null : canonicalServiceArea(qParam);
    const areaCities = area ? expandServiceAreasToCities([area]) : [];
    if (areaCities.length > 0) {
      if (!searchStatusCompatibleWithTransaction(transaction, status)) {
        return {
          listings: [],
          notFound: [],
          total: 0,
          nextCursor: null,
          limit: 0,
        };
      }
      const areaParams = parseListingSearchQueryParams(url.searchParams, {
        defaultLimit: 60,
        includeMapBounds: false,
      });
      const cards = await findFeedListings({
        cities: areaCities,
        transactionType: transaction,
        statuses: browseStatusesForSearch({
          status,
          transactionType: transaction,
        }),
        limit: MAX_LIMIT,
        minPrice: areaParams.minPrice,
        maxPrice: areaParams.maxPrice,
        minBeds: areaParams.minBeds,
        minBaths: areaParams.minBaths,
        propertyTypes: areaParams.propertyTypes,
      });
      const entitled = await filterListingCardsForAgentEntitlement(
        cards,
        input.entitlement,
      );
      const listings = enrichCards(entitled);
      return {
        listings,
        notFound: [],
        total: listings.length,
        nextCursor: null,
        limit: listings.length,
      };
    }
    if (!isClosedBrowseStatus(status)) {
      const cards = await findListingsByPreciseAddress(qParam, transaction);
      const entitled = await filterListingCardsForAgentEntitlement(
        cards,
        input.entitlement,
      );
      const listings = enrichCards(entitled);
      return {
        listings,
        notFound: [],
        total: listings.length,
        nextCursor: null,
        limit: listings.length,
      };
    }
  }

  if (qParam.length > 0 && qParam.length < 3) {
    return {
      listings: [],
      notFound: [],
      total: 0,
      nextCursor: null,
      limit: 0,
    };
  }

  const params = parseListingSearchQueryParams(url.searchParams, {
    defaultLimit: 60,
    includeMapBounds: false,
  });
  if (params.limit != null && params.limit > MAX_LIMIT) {
    params.limit = MAX_LIMIT;
  }
  params.entitlement = input.entitlement.entitlement;
  params.entitlementFilteringEnabled = true;
  params.stagingSnapshotVisible = input.entitlement.stagingSnapshotVisible;

  const provider = getListingProvider();
  const result = await provider.search(params);
  const entitled = await filterListingCardsForAgentEntitlement(
    result.items,
    input.entitlement,
  );
  const listings = enrichCards(entitled);
  return {
    listings,
    notFound: [],
    total: result.total ?? listings.length,
    nextCursor: result.nextCursor ?? null,
    limit: params.limit ?? 60,
  };
}
