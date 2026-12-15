/**
 * Public CMA link gate. A missing expiry stays open so existing reports
 * are not expired by a new field. Revocation and expiry hide the public
 * link only. They do not delete the report or block the agent's draft.
 */

export type ShareLinkState = "open" | "revoked" | "expired";

export function shareLinkState(input: {
  revokedAt: Date | null;
  shareExpiresAt: string | null | undefined;
  now: Date;
}): ShareLinkState {
  if (input.revokedAt) return "revoked";
  if (!input.shareExpiresAt) return "open";
  const expires = Date.parse(input.shareExpiresAt);
  if (!Number.isFinite(expires)) return "open";
  if (input.now.getTime() >= expires) return "expired";
  return "open";
}

export function defaultShareExpiry(now: Date): string {
  return new Date(now.getTime() + 90 * 24 * 60 * 60 * 1000).toISOString();
}

/** Public share document. Not a tenant website path and not the agent studio. */
export function isPublicCmaSharePath(raw: string): boolean {
  const withoutQuery = raw.split("?")[0] ?? "";
  const path = withoutQuery.startsWith("http")
    ? (() => {
        try {
          return new URL(withoutQuery).pathname;
        } catch {
          return withoutQuery;
        }
      })()
    : withoutQuery;
  const normalized = path.length > 1 && path.endsWith("/") ? path.slice(0, -1) : path;
  return /^\/cma\/[a-z0-9]{8,}$/i.test(normalized);
}
