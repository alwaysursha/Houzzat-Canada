import { isStale, type RateQuote } from "@/lib/mortgage/boc-rates";
import type { PublicMortgageRate, PublicMortgageRates, RateTerm } from "@/lib/mortgage/mortgage-public";

export const RATE_REFRESH_MS = 60 * 60 * 1000;

export const MORTGAGE_RATE_CACHE_ENTITY = {
  entityType: "platform.mortgage.rate-cache",
  entityId: "bank-of-canada",
} as const;

export const MORTGAGE_FALLBACK_AUDIT = {
  entityType: "platform_config",
  entityId: "mortgage_fallback_rate",
  action: "mortgage.fallback.set",
} as const;

const TERM_ORDER: readonly RateTerm[] = ["oneYear", "threeYear", "fiveYear"];

export type RateSnapshot = {
  quotes: RateQuote[];
  /** Last successful supplier check. Observation dates stay on each quote. */
  checkedAt: string | null;
  /** Last attempt, including a failed refresh. */
  attemptedAt: string | null;
  feed: "ok" | "unavailable";
};

export function validFallbackRate(value: unknown): number | null {
  if (typeof value !== "number" || !Number.isFinite(value) || value <= 0 || value > 30) {
    return null;
  }
  return value;
}

export function parseFallbackMetadata(metadata: unknown): number | null {
  if (!metadata || typeof metadata !== "object") return null;
  return validFallbackRate((metadata as { rate?: unknown }).rate);
}

/**
 * Keep every usable term. A newer observation replaces an older one.
 * An older or missing term never erases a newer saved observation.
 */
export function mergeRateQuotes(previous: readonly RateQuote[], incoming: readonly RateQuote[]): RateQuote[] {
  const byTerm = new Map<RateTerm, RateQuote>();
  for (const quote of previous) byTerm.set(quote.term, quote);
  for (const quote of incoming) {
    const saved = byTerm.get(quote.term);
    if (!saved || quote.observedOn >= saved.observedOn) byTerm.set(quote.term, quote);
  }
  return TERM_ORDER.flatMap((term) => {
    const quote = byTerm.get(term);
    return quote ? [quote] : [];
  });
}

export function shouldRefreshRates(snapshot: RateSnapshot | null, now = Date.now()): boolean {
  if (!snapshot?.attemptedAt) return true;
  const attempted = Date.parse(snapshot.attemptedAt);
  if (!Number.isFinite(attempted)) return true;
  return now - attempted >= RATE_REFRESH_MS;
}

export function toPublicMortgageRates(
  snapshot: RateSnapshot | null,
  fallback: number | null,
  now = Date.now(),
): PublicMortgageRates {
  const rates: PublicMortgageRate[] = (snapshot?.quotes ?? []).map((quote) => ({
    term: quote.term,
    rate: quote.rate,
    observedOn: quote.observedOn,
    checkedAt: quote.checkedAt,
    source: quote.source,
    kind: quote.kind,
    stale: isStale(quote, now),
  }));
  return {
    rates,
    fallback: validFallbackRate(fallback),
    feed: snapshot?.feed === "ok" && rates.length > 0 ? "ok" : "unavailable",
  };
}

export function parseRateSnapshot(body: string): RateSnapshot | null {
  try {
    const parsed = JSON.parse(body) as Partial<RateSnapshot>;
    if (!parsed || !Array.isArray(parsed.quotes)) return null;
    const quotes = parsed.quotes.filter(
      (quote): quote is RateQuote =>
        Boolean(quote) &&
        (quote.term === "oneYear" || quote.term === "threeYear" || quote.term === "fiveYear") &&
        typeof quote.rate === "number" &&
        quote.rate > 0 &&
        quote.rate <= 30 &&
        typeof quote.observedOn === "string" &&
        typeof quote.checkedAt === "string" &&
        quote.source === "Bank of Canada" &&
        quote.kind === "posted benchmark",
    );
    return {
      quotes,
      checkedAt: typeof parsed.checkedAt === "string" ? parsed.checkedAt : null,
      attemptedAt: typeof parsed.attemptedAt === "string" ? parsed.attemptedAt : null,
      feed: parsed.feed === "ok" ? "ok" : "unavailable",
    };
  } catch {
    return null;
  }
}

export function singleFlight<T>(slot: { current: Promise<T> | null }, task: () => Promise<T>): Promise<T> {
  if (!slot.current) {
    const pending = task().finally(() => {
      if (slot.current === pending) slot.current = null;
    });
    slot.current = pending;
  }
  return slot.current;
}
