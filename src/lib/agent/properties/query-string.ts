import type { AgentPropertySearchFilters } from "@/lib/agent/properties/types";

function withQuery(
  path: string,
  params: Record<string, string | undefined>,
): string {
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value == null || value === "") continue;
    search.set(key, value);
  }
  const qs = search.toString();
  return qs ? `${path}?${qs}` : path;
}

export function buildAgentPropertiesFeedQuery(
  filters: AgentPropertySearchFilters,
): string {
  return withQuery("/api/agent/properties/search", {
    mode: "feed",
    transactionType: filters.transactionType,
    sort: filters.sort,
    limit: "60",
    status: filters.listingStatus,
    minPrice: filters.minPrice.trim() || undefined,
    maxPrice: filters.maxPrice.trim() || undefined,
    minBeds: filters.minBeds.trim() || undefined,
    minBaths: filters.minBaths.trim() || undefined,
    openHouseOnly: filters.openHouseOnly ? "1" : undefined,
    propertyTypes:
      filters.propertyTypes.length > 0
        ? filters.propertyTypes.join(",")
        : undefined,
  });
}

export function buildAgentPropertiesSearchQuery(input: {
  q: string;
  filters: AgentPropertySearchFilters;
}): string {
  const q = input.q.trim();
  const status = input.filters.listingStatus;
  return withQuery("/api/agent/properties/search", {
    mode: q && status === "ACTIVE" ? "address" : undefined,
    q: q || undefined,
    transactionType: input.filters.transactionType,
    sort: input.filters.sort,
    limit: "60",
    status,
    minPrice: input.filters.minPrice.trim() || undefined,
    maxPrice: input.filters.maxPrice.trim() || undefined,
    minBeds: input.filters.minBeds.trim() || undefined,
    minBaths: input.filters.minBaths.trim() || undefined,
    openHouseOnly: input.filters.openHouseOnly ? "1" : undefined,
    propertyTypes:
      input.filters.propertyTypes.length > 0
        ? input.filters.propertyTypes.join(",")
        : undefined,
  });
}

export function agentMlsBatchSearchPath(mlsNumbers: string[]): string {
  return withQuery("/api/agent/properties/search", {
    mode: "exact",
    mls: mlsNumbers.join(","),
  });
}

export function agentMlsPrefixSearchPath(prefix: string): string {
  return withQuery("/api/agent/properties/search", {
    mode: "prefix",
    mls: prefix,
  });
}
