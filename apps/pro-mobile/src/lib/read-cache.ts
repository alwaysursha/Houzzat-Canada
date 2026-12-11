import type { ApiResponse } from "../types/api";

const MAX_ENTRIES = 48;

type Entry = {
  at: number;
  body: ApiResponse<unknown>;
};

const store = new Map<string, Entry>();

export function readCacheKey(workspaceId: string, endpoint: string): string {
  return `${workspaceId}\n${endpoint}`;
}

function pathOf(endpoint: string): string {
  return endpoint.split("?")[0] ?? endpoint;
}

/**
 * Leads, messages, appointments, activity, and launchpad are not served from
 * this cache. A cached copy of those would hide a newer record until the TTL.
 * Tasks and property search stay briefly cached. Auth routes are never stored.
 */
export function readCacheTtlMs(endpoint: string): number | null {
  const path = pathOf(endpoint);
  if (
    path.startsWith("/auth") ||
    path.includes("password") ||
    path.includes("token") ||
    path.startsWith("/launchpad") ||
    path.includes("/conversation") ||
    path.startsWith("/conversations") ||
    path.startsWith("/appointments") ||
    path.startsWith("/activity") ||
    path === "/leads" ||
    path.startsWith("/leads/")
  ) {
    return null;
  }
  if (path.startsWith("/tasks")) return 30_000;
  if (
    path.startsWith("/properties") ||
    path.startsWith("/listings") ||
    path.startsWith("/search")
  ) {
    return 30_000;
  }
  return null;
}

export function shouldKeepReadResult(
  captured: { accountId: string; role: string; workspaceId: string },
  current: { accountId: string; role: string; workspaceId: string },
): boolean {
  return (
    captured.workspaceId.length > 0 &&
    captured.accountId === current.accountId &&
    captured.role === current.role &&
    captured.workspaceId === current.workspaceId
  );
}

export function peekReadCache(
  workspaceId: string,
  endpoint: string,
  now = Date.now(),
): ApiResponse<unknown> | null {
  if (!workspaceId) return null;
  const ttl = readCacheTtlMs(endpoint);
  if (ttl == null) return null;
  const hit = store.get(readCacheKey(workspaceId, endpoint));
  if (!hit || !hit.body.ok) return null;
  if (now - hit.at > ttl) return null;
  return hit.body;
}

export function storeReadCache(
  workspaceId: string,
  endpoint: string,
  body: ApiResponse<unknown>,
  now = Date.now(),
): void {
  if (!workspaceId || !body.ok) return;
  if (readCacheTtlMs(endpoint) == null) return;
  const key = readCacheKey(workspaceId, endpoint);
  if (store.has(key)) store.delete(key);
  store.set(key, { at: now, body });
  while (store.size > MAX_ENTRIES) {
    const oldest = store.keys().next().value;
    if (oldest === undefined) break;
    store.delete(oldest);
  }
}

export function invalidateReadCache(
  workspaceId: string | null,
  endpoint?: string,
): void {
  const root = endpoint
    ? pathOf(endpoint).split("/").filter(Boolean)[0]
    : undefined;
  for (const key of [...store.keys()]) {
    const splitAt = key.indexOf("\n");
    const ws = key.slice(0, splitAt);
    const path = pathOf(key.slice(splitAt + 1));
    if (
      workspaceId &&
      ws !== workspaceId &&
      !ws.endsWith(`:${workspaceId}`)
    ) {
      continue;
    }
    if (root && !path.startsWith(`/${root}`)) continue;
    store.delete(key);
  }
}

export function clearReadCache(): void {
  store.clear();
}

export function readCacheSize(): number {
  return store.size;
}
