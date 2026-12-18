// SERVER ONLY. No API keys, no user-controlled URLs.
import {
  SERIES,
  BANK_OF_CANADA_POSTED_RATES_URL,
  type RateTerm,
} from "@/lib/mortgage/mortgage-public";

export { SERIES, BANK_OF_CANADA_POSTED_RATES_URL as SOURCE_URL };
export type { RateTerm };

export type RateQuote = {
  term: RateTerm;
  rate: number;
  observedOn: string;
  checkedAt: string;
  source: "Bank of Canada";
  kind: "posted benchmark";
};

export function parseRates(body: unknown, checkedAt = new Date().toISOString()): RateQuote[] {
  const rows = (body as { observations?: Record<string, unknown>[] } | null)?.observations;
  if (!Array.isArray(rows)) throw new Error("Invalid Valet response");
  return (Object.entries(SERIES) as [RateTerm, string][]).flatMap(([term, id]) => {
    const sorted = [...rows]
      .filter(
        (row) =>
          row &&
          typeof row.d === "string" &&
          /^\d{4}-\d{2}-\d{2}$/.test(row.d) &&
          Number.isFinite(Date.parse(row.d)) &&
          Date.parse(row.d) <= Date.parse(checkedAt),
      )
      .sort((a, b) => String(b.d).localeCompare(String(a.d)));
    for (const row of sorted) {
      const raw = (row[id] as { v?: unknown } | undefined)?.v;
      if (typeof raw !== "string" && typeof raw !== "number") continue;
      if (String(raw).trim() === "") continue;
      const rate = Number(raw);
      if (Number.isFinite(rate) && rate > 0 && rate <= 30) {
        return [
          {
            term,
            rate,
            observedOn: String(row.d),
            checkedAt,
            source: "Bank of Canada" as const,
            kind: "posted benchmark" as const,
          },
        ];
      }
    }
    return [];
  });
}

export async function fetchRates(): Promise<RateQuote[]> {
  const url =
    "https://www.bankofcanada.ca/valet/observations/" +
    Object.values(SERIES).join(",") +
    "/json?recent=4";
  const res = await fetch(url, {
    signal: AbortSignal.timeout(5000),
    headers: { Accept: "application/json" },
    cache: "no-store",
  });
  if (!res.ok) throw new Error("Bank of Canada unavailable");
  const rates = parseRates(await res.json());
  if (!rates.length) throw new Error("No usable rate observations");
  return rates;
}

export function isStale(quote: RateQuote, now = Date.now()) {
  return now - Date.parse(quote.observedOn) > 10 * 86400000;
}
