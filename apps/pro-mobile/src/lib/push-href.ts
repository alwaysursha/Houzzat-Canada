/**
 * Stage 5.11 — sanitize FCM data.href for native navigation (web push-href parity).
 * Absolute URLs / hostnames rejected — native only.
 */

import { readQueryParam } from "./query-string";

const MAX_HREF_LEN = 512;

export function sanitizePushHref(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const trimmed = raw.trim();
  if (!trimmed || trimmed.length > MAX_HREF_LEN) return null;

  const lower = trimmed.toLowerCase();
  if (
    lower.startsWith("javascript:") ||
    lower.startsWith("data:") ||
    lower.startsWith("vbscript:") ||
    lower.startsWith("file:") ||
    lower.startsWith("blob:")
  ) {
    return null;
  }

  if (/^[a-z][a-z0-9+.-]*:/i.test(trimmed) || trimmed.startsWith("//")) {
    return null;
  }

  if (!trimmed.startsWith("/")) return null;
  if (trimmed.includes("\\") || trimmed.includes("\0")) return null;

  const pathOnly = trimmed.split(/[?#]/, 1)[0] ?? trimmed;
  const segments = pathOnly.split("/");
  if (segments.some((s) => s === ".." || s === ".")) return null;

  if (!(pathOnly === "/agent" || pathOnly.startsWith("/agent/"))) {
    return null;
  }

  return trimmed;
}

export type PushNavTarget =
  | { kind: "lead"; leadId: string }
  | { kind: "chat"; leadId: string }
  | { kind: "chats" }
  | { kind: "chat-unavailable" }
  | { kind: "tasks" }
  | { kind: "home" };

function leadIdFromHrefQuery(href: string): string | null {
  const queryStart = href.indexOf("?");
  if (queryStart < 0) return null;
  const lead = readQueryParam(href.slice(queryStart + 1), "lead");
  if (!lead) return null;
  return cleanPushId(lead);
}

/** Map canonical staff push href → native destination. */
export function resolvePushNavTarget(rawHref: unknown): PushNavTarget {
  try {
    return resolvePushNavTargetInner(rawHref);
  } catch {
    return { kind: "home" };
  }
}

function resolvePushNavTargetInner(rawHref: unknown): PushNavTarget {
  const href = sanitizePushHref(rawHref);
  if (!href) return { kind: "home" };

  const pathOnly = href.split(/[?#]/, 1)[0] ?? href;
  const openLead = pathOnly.match(/^\/agent\/open-lead\/([^/]+)$/);
  if (openLead?.[1]) {
    try {
      return { kind: "lead", leadId: decodeURIComponent(openLead[1]) };
    } catch {
      return { kind: "home" };
    }
  }

  if (pathOnly === "/agent/leads" || pathOnly.startsWith("/agent/leads/")) {
    const leadId = leadIdFromHrefQuery(href);
    if (leadId) return { kind: "lead", leadId };
  }

  if (pathOnly === "/agent/tasks" || pathOnly.startsWith("/agent/tasks/")) {
    return { kind: "tasks" };
  }

  if (pathOnly === "/agent/chats" || pathOnly.startsWith("/agent/chats/")) {
    const leadId = leadIdFromHrefQuery(href);
    if (leadId) return { kind: "chat", leadId };
    return { kind: "chats" };
  }

  return { kind: "home" };
}

export function cleanPushId(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  if (trimmed.length < 1 || trimmed.length > 80) return null;
  if (/[\s/?#\\]/.test(trimmed)) return null;
  return trimmed;
}

/**
 * Chat taps route by the lead id in the href, or by the leadId data field
 * when the query string did not survive the Android intent. A chat
 * notification with neither does not open another lead.
 */
export function resolveStaffPushTarget(input: {
  href?: unknown;
  type?: unknown;
  leadId?: unknown;
}): PushNavTarget {
  try {
    const fromHref = resolvePushNavTarget(input.href);
    // A specific href destination wins over a conflicting explicit leadId.
    if (fromHref.kind === "chat" || fromHref.kind === "lead" || fromHref.kind === "tasks") {
      return fromHref;
    }
    const leadId = cleanPushId(input.leadId);
    const type = typeof input.type === "string" ? input.type.trim() : "";
    if (leadId && (type === "chat_message" || fromHref.kind === "chats")) {
      return { kind: "chat", leadId };
    }
    if (type === "chat_message") return { kind: "chat-unavailable" };
    return fromHref;
  } catch {
    return { kind: "home" };
  }
}

export type NotificationPresence = "foreground" | "background" | "cold-start";

export type NotificationIntentPlan = {
  presence: NotificationPresence;
  target: PushNavTarget;
  /** A tapped notification opens the agent desk, including for owners. */
  leaveCommandCentre: true;
  retainCurrentScreen: false;
};

/** A notification tap uses the same destination in every process state. */
export function planNotificationIntent(input: {
  presence: NotificationPresence;
  href: unknown;
}): NotificationIntentPlan {
  return {
    presence: input.presence,
    target: resolvePushNavTarget(input.href),
    leaveCommandCentre: true,
    retainCurrentScreen: false,
  };
}

/** Resume without a notification keeps the screen that was already open. */
export function planBackgroundResume(
  notificationHref: unknown | null,
): NotificationIntentPlan | { retainCurrentScreen: true } {
  if (typeof notificationHref !== "string" || notificationHref.trim().length === 0) {
    return { retainCurrentScreen: true };
  }
  return planNotificationIntent({ presence: "background", href: notificationHref });
}
