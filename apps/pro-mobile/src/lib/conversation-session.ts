/**
 * In-memory conversation panel shared by Main Chats and Lead Profile.
 * Keyed by workspace and lead. Cleared on logout and workspace change.
 * Not persisted. The API remains the authorization boundary.
 */

import type { MobileChatPanel } from "./chats-response";

const panels = new Map<string, MobileChatPanel>();
const inflight = new Map<string, Promise<unknown>>();

function sessionKey(workspaceId: string, leadId: string): string {
  return `${workspaceId}\n${leadId}`;
}

export function peekConversationSession(
  workspaceId: string,
  leadId: string,
): MobileChatPanel | null {
  return panels.get(sessionKey(workspaceId, leadId)) ?? null;
}

export function writeConversationSession(
  workspaceId: string,
  leadId: string,
  panel: MobileChatPanel,
): void {
  panels.set(sessionKey(workspaceId, leadId), panel);
}

export function clearConversationSessions(workspaceId?: string): void {
  if (!workspaceId) {
    panels.clear();
    inflight.clear();
    return;
  }
  const prefix = `${workspaceId}\n`;
  for (const key of [...panels.keys()]) {
    if (key.startsWith(prefix)) panels.delete(key);
  }
  for (const key of [...inflight.keys()]) {
    if (key.startsWith(prefix)) inflight.delete(key);
  }
}

/** Keep older pages already loaded, and replace the latest page from the server. */
export function mergeLatestConversation(
  prev: MobileChatPanel,
  incoming: MobileChatPanel,
): MobileChatPanel {
  const incomingIds = new Set(incoming.messages.map((message) => message.id));
  const older = prev.messages.filter((message) => !incomingIds.has(message.id));
  const messages = [...older, ...incoming.messages].sort(
    (a, b) => Date.parse(a.createdAt) - Date.parse(b.createdAt),
  );
  return {
    ...incoming,
    messages,
    page: older.length > 0 ? prev.page : incoming.page,
  };
}

/** One network read for simultaneous opens of the same conversation page. */
export function beginConversationRequest<T>(
  requestKey: string,
  run: () => Promise<T>,
): Promise<T> {
  const existing = inflight.get(requestKey);
  if (existing) return existing as Promise<T>;
  const promise = run().finally(() => {
    if (inflight.get(requestKey) === promise) inflight.delete(requestKey);
  });
  inflight.set(requestKey, promise);
  return promise;
}
