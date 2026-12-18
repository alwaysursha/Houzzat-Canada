import { prisma } from "@/lib/prisma";
import { writePlatformAuditEvent } from "@/lib/platform/audit";
import { fetchRates } from "@/lib/mortgage/boc-rates";
import {
  MORTGAGE_FALLBACK_AUDIT,
  MORTGAGE_RATE_CACHE_ENTITY,
  mergeRateQuotes,
  parseFallbackMetadata,
  parseRateSnapshot,
  shouldRefreshRates,
  singleFlight,
  toPublicMortgageRates,
  validFallbackRate,
  type RateSnapshot,
} from "@/lib/mortgage/rate-policy";
import type { PublicMortgageRates } from "@/lib/mortgage/mortgage-public";

const refreshSlot: { current: Promise<PublicMortgageRates> | null } = { current: null };

async function readSnapshot(): Promise<RateSnapshot | null> {
  const row = await prisma.aiContentCache.findUnique({
    where: { entityType_entityId: MORTGAGE_RATE_CACHE_ENTITY },
    select: { body: true },
  });
  return row ? parseRateSnapshot(row.body) : null;
}

async function writeSnapshot(snapshot: RateSnapshot): Promise<void> {
  const body = JSON.stringify(snapshot);
  await prisma.aiContentCache.upsert({
    where: { entityType_entityId: MORTGAGE_RATE_CACHE_ENTITY },
    create: {
      ...MORTGAGE_RATE_CACHE_ENTITY,
      contentHash: snapshot.attemptedAt ?? "mortgage-rates",
      body,
      model: "boc-valet",
    },
    update: {
      contentHash: snapshot.attemptedAt ?? "mortgage-rates",
      body,
      model: "boc-valet",
    },
  });
}

export async function readMortgageFallbackRate(): Promise<{
  rate: number | null;
  updatedAt: string | null;
}> {
  const row = await prisma.platformAuditEvent.findFirst({
    where: {
      entityType: MORTGAGE_FALLBACK_AUDIT.entityType,
      entityId: MORTGAGE_FALLBACK_AUDIT.entityId,
      action: MORTGAGE_FALLBACK_AUDIT.action,
    },
    orderBy: { createdAt: "desc" },
    select: { metadata: true, createdAt: true },
  });
  return {
    rate: parseFallbackMetadata(row?.metadata),
    updatedAt: row?.createdAt.toISOString() ?? null,
  };
}

export async function saveMortgageFallbackRate(input: {
  operatorId: string;
  rate: number;
}): Promise<{ rate: number }> {
  const rate = validFallbackRate(input.rate);
  if (rate == null) throw new Error("Enter a fallback rate greater than 0 and at most 30.");
  await writePlatformAuditEvent({
    actorOperatorId: input.operatorId,
    actorType: "OPERATOR",
    action: MORTGAGE_FALLBACK_AUDIT.action,
    entityType: MORTGAGE_FALLBACK_AUDIT.entityType,
    entityId: MORTGAGE_FALLBACK_AUDIT.entityId,
    summary: "Saved the platform mortgage fallback rate.",
    metadata: { rate, kind: "fallback" },
  });
  return { rate };
}

async function loadPublicMortgageRates(
  now = new Date(),
  persist = true,
): Promise<PublicMortgageRates> {
  const [stored, fallbackRow] = await Promise.all([
    readSnapshot().catch(() => null),
    readMortgageFallbackRate().catch(() => ({ rate: null, updatedAt: null })),
  ]);
  let snapshot = stored;
  if (shouldRefreshRates(snapshot, now.getTime())) {
    const attemptedAt = now.toISOString();
    try {
      const incoming = await fetchRates();
      snapshot = {
        quotes: mergeRateQuotes(snapshot?.quotes ?? [], incoming),
        checkedAt: incoming[0]?.checkedAt ?? attemptedAt,
        attemptedAt,
        feed: "ok",
      };
    } catch {
      snapshot = {
        quotes: snapshot?.quotes ?? [],
        checkedAt: snapshot?.checkedAt ?? null,
        attemptedAt,
        feed: "unavailable",
      };
    }
    if (persist) {
      try {
        await writeSnapshot(snapshot);
      } catch {
        // Last-known-good remains in memory for this response when the cache write fails.
      }
    }
  }
  return toPublicMortgageRates(snapshot, fallbackRow.rate, now.getTime());
}

/** Platform-wide posted benchmarks. One refresh at a time in this instance. */
export function getPublicMortgageRates(options?: { persist?: boolean }): Promise<PublicMortgageRates> {
  const persist = options?.persist !== false;
  return singleFlight(refreshSlot, () => loadPublicMortgageRates(new Date(), persist));
}
