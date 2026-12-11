/** Navigation that arrived while Command Centre was the visible shell. */

type PendingStaffPush =
  | { kind: "thread"; leadId: string }
  | { kind: "inbox" }
  | { kind: "unavailable" }
  | { kind: "tasks" };

let pending: PendingStaffPush | null = null;

export function stashChatPush(leadId: string): void {
  const trimmed = leadId.trim();
  pending = trimmed.length > 0 ? { kind: "thread", leadId: trimmed } : { kind: "inbox" };
}

export function stashChatInbox(): void {
  pending = { kind: "inbox" };
}

export function stashChatUnavailable(): void {
  pending = { kind: "unavailable" };
}

export function stashTasksPush(): void {
  pending = { kind: "tasks" };
}

export function takeStaffPush(): PendingStaffPush | null {
  const next = pending;
  pending = null;
  return next;
}
