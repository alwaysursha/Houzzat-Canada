/**
 * Stage 5.11 — in-app push tap navigation bus (no WebView / hostname).
 * The latest tap wins. A repeated delivery of the same message is ignored.
 */

import type { PushNavTarget } from "./push-href";
import { cleanPushId, resolveStaffPushTarget } from "./push-href";

type Listener = (target: PushNavTarget) => void;

export type PushOpenInput = {
  href?: unknown;
  type?: unknown;
  leadId?: unknown;
  conversationId?: unknown;
  messageId?: unknown;
};

const listeners = new Set<Listener>();
let pending: PushNavTarget | null = null;
let lastKey = "";
let lastAt = 0;

function asInput(rawHrefOrInput: unknown, rawType?: unknown): PushOpenInput {
  if (rawHrefOrInput && typeof rawHrefOrInput === "object") {
    return rawHrefOrInput as PushOpenInput;
  }
  return { href: rawHrefOrInput, type: rawType };
}

function targetKey(target: PushNavTarget, messageId: string | null): string {
  const leadId = "leadId" in target ? target.leadId : "";
  return `${target.kind}:${leadId}:${messageId ?? ""}`;
}

export function publishPushNavigation(rawHref: unknown, rawType?: unknown): void {
  const input = asInput(rawHref, rawType);
  const target = resolveStaffPushTarget(input);
  const href = typeof input.href === "string" ? input.href.trim() : "";
  const type = typeof input.type === "string" ? input.type.trim() : "";
  const leadId = cleanPushId(input.leadId);
  if (!href && !type && !leadId) return;
  if (target.kind === "home" && !href) return;

  const messageId = cleanPushId(input.messageId);
  const key = targetKey(target, messageId);
  const now = Date.now();
  if (key === lastKey && now - lastAt < 1500) return;
  lastKey = key;
  lastAt = now;

  if (listeners.size === 0) {
    pending = target;
    return;
  }
  pending = null;
  for (const listener of listeners) {
    try {
      listener(target);
    } catch {
      // ignore listener errors
    }
  }
}

export function subscribePushNavigation(listener: Listener): () => void {
  listeners.add(listener);
  if (pending) {
    const next = pending;
    pending = null;
    try {
      listener(next);
    } catch {
      // ignore
    }
  }
  return () => {
    listeners.delete(listener);
  };
}
