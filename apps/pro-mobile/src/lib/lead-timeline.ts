import { mobileApiClient } from "../api/client";
import type { MobileLeadActivity } from "../types/lead";
import { buildQueryString } from "./query-string";

export type LeadTimelineScope = "recent" | "history";

export type LeadTimelinePage = {
  items: MobileLeadActivity[];
  hasMore: boolean;
  scope: LeadTimelineScope;
};

function asRecord(value: unknown): Record<string, unknown> | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  return value as Record<string, unknown>;
}

function asActivity(value: unknown): MobileLeadActivity | null {
  const row = asRecord(value);
  if (!row) return null;
  const id = typeof row.id === "string" ? row.id : "";
  const type = typeof row.type === "string" ? row.type : "";
  const createdAt = typeof row.createdAt === "string" ? row.createdAt : "";
  if (!id || !type || !createdAt) return null;
  const noteId = typeof row.noteId === "string" && row.noteId.trim() ? row.noteId : undefined;
  const listing = asRecord(row.listing);
  return {
    id,
    type,
    title: typeof row.title === "string" ? row.title : null,
    body: typeof row.body === "string" ? row.body : null,
    mlsNumber: typeof row.mlsNumber === "string" ? row.mlsNumber : null,
    createdAt,
    ...(row.pinned === true ? { pinned: true } : {}),
    ...(noteId ? { noteId } : {}),
    ...(listing
      ? {
          listing: {
            mlsNumber: typeof listing.mlsNumber === "string" ? listing.mlsNumber : null,
            address: typeof listing.address === "string" ? listing.address : null,
            imageUrl: typeof listing.imageUrl === "string" ? listing.imageUrl : null,
            status: typeof listing.status === "string" ? listing.status : null,
            transactionType:
              typeof listing.transactionType === "string" ? listing.transactionType : null,
            listPrice:
              typeof listing.listPrice === "number" && Number.isFinite(listing.listPrice)
                ? listing.listPrice
                : null,
            soldPrice:
              typeof listing.soldPrice === "number" &&
              Number.isFinite(listing.soldPrice) &&
              listing.soldPrice > 0
                ? listing.soldPrice
                : null,
            soldAt: typeof listing.soldAt === "string" ? listing.soldAt : null,
          },
        }
      : {}),
  };
}

export async function fetchLeadTimeline(
  leadId: string,
  input: { scope: LeadTimelineScope; before?: string | null },
): Promise<LeadTimelinePage | null> {
  const qs = buildQueryString({ scope: input.scope, before: input.before });
  const res = await mobileApiClient.get(
    `/leads/${encodeURIComponent(leadId)}/timeline?${qs}`,
  );
  if (!res.ok) return null;
  const payload = asRecord(res.data);
  if (!payload || !Array.isArray(payload.items)) return null;
  const items = payload.items
    .map(asActivity)
    .filter((item): item is MobileLeadActivity => item !== null);
  const scope: LeadTimelineScope = payload.scope === "history" ? "history" : "recent";
  return {
    items,
    hasMore: payload.hasMore === true,
    scope,
  };
}
