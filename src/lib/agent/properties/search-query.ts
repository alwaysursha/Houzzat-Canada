export const MIN_PROPERTY_SEARCH_LENGTH = 3;
export const SHORT_SEARCH_HINT = "Type at least 3 characters to search.";

export function propertiesBrowsePhase(
  query: string,
): "feed" | "short" | "search" {
  const trimmed = query.trim();
  if (!trimmed) return "feed";
  if (trimmed.length < MIN_PROPERTY_SEARCH_LENGTH) return "short";
  return "search";
}

const MLS_COMPLETE = /^[A-Z]{1,3}\d{7,8}$/;
const MLS_PREFIX = /^[A-Z]{1,3}\d{1,10}$/;
const MLS_SEPARATOR = /[\s,;]+/;

export type AgentPropertyQuery =
  | { kind: "empty" }
  | { kind: "short" }
  | { kind: "address"; q: string }
  | { kind: "mls-prefix"; prefix: string }
  | { kind: "mls"; mlsNumbers: string[]; rejected: string[] };

export function parseAgentPropertyQuery(raw: string): AgentPropertyQuery {
  const trimmed = raw.trim();
  if (!trimmed) return { kind: "empty" };
  if (trimmed.length < MIN_PROPERTY_SEARCH_LENGTH) return { kind: "short" };

  const tokens = trimmed
    .split(MLS_SEPARATOR)
    .map((token) => token.trim())
    .filter(Boolean);
  const mlsNumbers: string[] = [];
  const prefixes: string[] = [];
  const rejected: string[] = [];
  const seen = new Set<string>();

  for (const token of tokens) {
    const cleaned = token.replace(/^#/, "").toUpperCase();
    if (MLS_COMPLETE.test(cleaned)) {
      if (seen.has(cleaned)) continue;
      seen.add(cleaned);
      mlsNumbers.push(cleaned);
      continue;
    }
    if (MLS_PREFIX.test(cleaned)) {
      prefixes.push(cleaned);
      continue;
    }
    rejected.push(cleaned);
  }

  const onlyCompleteMls =
    mlsNumbers.length > 0 && prefixes.length === 0 && rejected.length === 0;
  const batchWithExtras = mlsNumbers.length >= 2 && prefixes.length === 0;
  if (onlyCompleteMls || batchWithExtras) {
    return {
      kind: "mls",
      mlsNumbers,
      rejected: onlyCompleteMls ? [] : rejected,
    };
  }

  if (tokens.length === 1 && prefixes.length === 1 && mlsNumbers.length === 0) {
    return { kind: "mls-prefix", prefix: prefixes[0]! };
  }

  return { kind: "address", q: trimmed };
}

export function listingsForAgentQuery<T extends { mlsNumber: string }>(
  query: AgentPropertyQuery,
  listings: T[],
): T[] {
  switch (query.kind) {
    case "empty":
    case "short":
      return [];
    case "mls": {
      const wanted = new Set(query.mlsNumbers);
      return listings.filter((listing) =>
        wanted.has(listing.mlsNumber.toUpperCase()),
      );
    }
    case "mls-prefix":
      return listings.filter((listing) =>
        listing.mlsNumber.toUpperCase().startsWith(query.prefix),
      );
    case "address":
      return listings;
    default: {
      const exhaustive: never = query;
      return exhaustive;
    }
  }
}

export function missingMlsNumbers(
  query: AgentPropertyQuery,
  listings: Array<{ mlsNumber: string }>,
): string[] {
  if (query.kind !== "mls") return [];
  const found = new Set(listings.map((listing) => listing.mlsNumber.toUpperCase()));
  return query.mlsNumbers.filter((mls) => !found.has(mls));
}
