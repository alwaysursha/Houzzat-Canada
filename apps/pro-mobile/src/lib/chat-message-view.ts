/**
 * Display fields already present on the mobile conversation payload.
 * Does not request reactions, audio, or listing rows.
 */

export const PEER_TYPING_SNAPSHOT_MS = 5_000;

export type ChatReplyView = {
  senderName: string;
  body: string;
};

export type ChatReactionView = {
  key: string;
  count: number;
  reactedByMe: boolean;
};

export type ChatVoiceNoteView = {
  id: string;
  durationMs: number | null;
  mimeType: string;
};

export function listingCardFromShare(share: ChatListingShareView): {
  mlsNumber: string;
  status: string;
  transactionType: "SALE" | "LEASE";
  propertyType: string;
  listPrice: number;
  soldPrice: null;
  beds: number;
  baths: number;
  sqft: null;
  addressLine: string;
  unitNumber: null;
  city: string;
  community: null;
  primaryImageUrl: string | null;
  daysOnMarket: number;
  listedAt: string;
  soldAt: null;
  timingLabel: string;
} {
  return {
    mlsNumber: share.mlsNumber,
    status: share.status,
    transactionType: share.transactionType === "LEASE" ? "LEASE" : "SALE",
    propertyType: share.propertyType ?? "",
    listPrice: share.listPrice,
    soldPrice: null,
    beds: share.beds,
    baths: share.baths,
    sqft: null,
    addressLine: share.addressLine,
    unitNumber: null,
    city: share.city,
    community: null,
    primaryImageUrl: share.primaryImageUrl,
    daysOnMarket: 0,
    listedAt: "",
    soldAt: null,
    timingLabel: "",
  };
}

export type ChatListingShareView = {
  mlsNumber: string;
  listPrice: number;
  status: string;
  transactionType: string;
  propertyType: string | null;
  beds: number;
  baths: number;
  addressLine: string;
  city: string;
  primaryImageUrl: string | null;
};

const LISTING_STATUSES = new Set(["ACTIVE", "SOLD_CONDITIONAL"]);
const LISTING_TRANSACTIONS = new Set(["SALE", "LEASE"]);

function record(value: unknown): Record<string, unknown> | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  return value as Record<string, unknown>;
}

function text(value: unknown, max: number): string | null {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  if (!trimmed || trimmed.length > max) return null;
  return trimmed;
}

function finiteNumber(value: unknown): number | null {
  return typeof value === "number" && Number.isFinite(value) ? value : null;
}

export function readChatReply(raw: unknown): ChatReplyView | null {
  const row = record(raw);
  if (!row) return null;
  const senderName = text(row.senderName, 120) ?? "Message";
  if (row.deleted === true) {
    return { senderName, body: "Deleted message" };
  }
  const body = text(row.body, 280) ?? "Message";
  return { senderName, body };
}

export function readChatReactions(raw: unknown): ChatReactionView[] {
  if (!Array.isArray(raw)) return [];
  const views: ChatReactionView[] = [];
  for (const item of raw) {
    const row = record(item);
    if (!row) continue;
    const key = text(row.key, 16);
    const count = finiteNumber(row.count);
    if (!key || count == null || count <= 0) continue;
    views.push({
      key,
      count: Math.min(999, Math.floor(count)),
      reactedByMe: row.reactedByMe === true,
    });
    if (views.length >= 8) break;
  }
  return views;
}

export function readChatVoiceNote(raw: unknown): ChatVoiceNoteView | null {
  if (!Array.isArray(raw)) return null;
  for (const item of raw) {
    const row = record(item);
    if (!row || row.kind !== "VOICE_NOTE") continue;
    const id = text(row.id, 80);
    const mimeType = text(row.mimeType, 80);
    if (!id || !mimeType) continue;
    const duration = finiteNumber(row.durationMs);
    return {
      id,
      mimeType,
      durationMs:
        duration == null ? null : Math.max(0, Math.min(duration, 120_000)),
    };
  }
  return null;
}

export function formatVoiceDuration(durationMs: number | null): string | null {
  if (durationMs == null) return null;
  const totalSec = Math.max(0, Math.floor(durationMs / 1000));
  const minutes = Math.floor(totalSec / 60);
  const seconds = totalSec % 60;
  return `${minutes}:${String(seconds).padStart(2, "0")}`;
}

export function readListingShare(payload: unknown): ChatListingShareView | "fallback" | null {
  const row = record(payload);
  if (!row || row.card !== "LISTING_SHARE") return null;
  if (row.version !== 1) return "fallback";
  const mlsNumber = text(row.mlsNumber, 32);
  const addressLine = text(row.addressLine, 200);
  const city = text(row.city, 100);
  const status = text(row.status, 40);
  const transactionType = text(row.transactionType, 16);
  const listPrice = finiteNumber(row.listPrice);
  const beds = finiteNumber(row.beds);
  const baths = finiteNumber(row.baths);
  if (
    !mlsNumber ||
    !addressLine ||
    !city ||
    !status ||
    !LISTING_STATUSES.has(status) ||
    !transactionType ||
    !LISTING_TRANSACTIONS.has(transactionType) ||
    listPrice == null ||
    listPrice < 0 ||
    beds == null ||
    beds < 0 ||
    baths == null ||
    baths < 0
  ) {
    return "fallback";
  }
  const image = text(row.primaryImageUrl, 2048);
  const propertyType = text(row.propertyType, 40);
  return {
    mlsNumber,
    addressLine,
    city,
    status,
    transactionType,
    propertyType,
    listPrice: Math.floor(listPrice),
    beds,
    baths,
    primaryImageUrl: image && /^https?:\/\//.test(image) ? image : null,
  };
}

export function formatListingPrice(centsOrDollars: number): string {
  return new Intl.NumberFormat("en-CA", {
    style: "currency",
    currency: "CAD",
    maximumFractionDigits: 0,
  }).format(centsOrDollars);
}

/** The server boolean is already expired when false. A true value is only trusted briefly. */
export function peerTypingStillVisible(
  active: boolean,
  receivedAt: number,
  now: number,
): boolean {
  if (!active) return false;
  return now - receivedAt >= 0 && now - receivedAt < PEER_TYPING_SNAPSHOT_MS;
}
