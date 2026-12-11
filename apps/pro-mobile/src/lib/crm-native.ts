/**
 * Display helpers for the deployed CRM contracts.
 * Attribution and verification decisions stay on the server.
 */

export type VerificationChannel = "phone" | "email";

export type VerificationAction = "verified" | "unverified" | "invalid";

export type EngagementCounts = {
  views: number;
  saved: number;
  fav: number;
  inq: number;
};

export function localCalendarDayKey(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso.slice(0, 10);
  return date.toDateString();
}

/**
 * Chip label for events the shared CRM already classifies.
 * First-view copy comes from the activity body the API stored.
 */
export function activityChipLabel(type: string, body: string | null): string | null {
  if (body?.startsWith("First property viewed")) return "First property viewed";
  if (body?.startsWith("First website visit")) return "First website visit";
  if (body?.includes("Reconciled into Unsubscribed")) {
    return "Historical unsubscribe reconciliation";
  }
  if (body?.includes("re-enabled email")) return "Authorized resubscription";
  if (type.toLowerCase() === "unsubscribe") {
    if (body?.toLowerCase().includes("agent")) return "Agent-initiated unsubscribe";
    return "Customer-initiated unsubscribe";
  }
  const normalized = type.toUpperCase();
  switch (normalized) {
    case "PHONE_OTP_VERIFIED":
      return "Cell Number OTP Verified";
    case "EMAIL_SYSTEM_VERIFIED":
      return "Email System Verified";
    case "PHONE_AGENT_VERIFIED":
      return "Cell Number Agent Verified";
    case "EMAIL_AGENT_VERIFIED":
      return "Email Agent Verified";
    case "QUALIFICATION_COMPLETED":
      return "Qualification Questions Completed";
    case "QUALIFICATION_ANSWERS_UPDATED":
      return "Qualification Answers Updated";
    case "LEAD_REGISTERED":
      return "New lead registration";
    case "CONTACT_VERIFICATION_RESET":
      return "Contact Verification Reset";
    default:
      return activityKindLabel(type);
  }
}

/** Website visits must not be labeled as listing views. */
export function activityKindLabel(type: string): string | null {
  const normalized = type.toUpperCase();
  if (normalized === "PAGE_VIEW" || normalized === "WEBSITE_VISIT") {
    return "Website visit";
  }
  if (normalized === "VERIFICATION_OVERRIDE") return "Verification";
  if (normalized === "UNSUBSCRIBE" || normalized === "EMAIL_UNSUBSCRIBE") {
    return "Unsubscribed";
  }
  if (normalized === "QUALIFICATION" || normalized === "QUALIFICATION_ANSWER") {
    return "Qualification";
  }
  return null;
}

export function contactUpdatePendingCopy(
  channel: VerificationChannel,
  requestedAt: string | null | undefined,
): string {
  const awaiting =
    channel === "phone"
      ? "Awaiting an updated cell number."
      : "Awaiting an updated email address.";
  const when = requestedAt ? formatRequestTime(requestedAt) : null;
  return when
    ? `Contact update requested. ${awaiting} Requested ${when}.`
    : `Contact update requested. ${awaiting}`;
}

function formatRequestTime(iso: string): string | null {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return null;
  return date.toLocaleString("en-US", {
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
}

export function listEngagementCounts(lead: {
  engagement?: Partial<EngagementCounts> | null;
}): EngagementCounts | null {
  const counts = lead.engagement;
  if (!counts) return null;
  return {
    views: countOrZero(counts.views),
    saved: countOrZero(counts.saved),
    fav: countOrZero(counts.fav),
    inq: countOrZero(counts.inq),
  };
}

function countOrZero(value: unknown): number {
  return typeof value === "number" && Number.isFinite(value) ? value : 0;
}

const PROPERTY_ACTIVITY =
  /LISTING|PROPERTY|FAVOR|FAVOUR|HEART|INQUIRY|SHOWING|VIEWING|REGISTRATION_PROPERTY/;

/** Agent listing detail opens only for a real MLS reference, never from address text. */
export function activityListingMls(
  type: string,
  mlsNumber: string | null | undefined,
): string | null {
  const mls = mlsNumber?.trim();
  if (!mls) return null;
  const normalized = type.toUpperCase();
  if (
    normalized === "PAGE_VIEW" ||
    normalized === "WEBSITE_VISIT" ||
    normalized.includes("SEARCH")
  ) {
    return null;
  }
  if (
    PROPERTY_ACTIVITY.test(normalized) ||
    normalized.includes("SAVE") ||
    normalized.includes("VIEW")
  ) {
    return mls;
  }
  return null;
}

let queuedContactEdit: {
  leadId: string;
  field: "phone" | "email" | "address";
} | null = null;

export function queueContactEditor(
  leadId: string,
  field: "phone" | "email" | "address",
): void {
  queuedContactEdit = { leadId, field };
}

export function takeQueuedContactEditor(
  leadId: string,
): "phone" | "email" | "address" | null {
  if (queuedContactEdit?.leadId !== leadId) return null;
  const field = queuedContactEdit.field;
  queuedContactEdit = null;
  return field;
}

export function verificationIndicator(
  label: string | null | undefined,
): "check" | "warn" | "cross" | null {
  if (!label) return null;
  if (label === "Invalid") return "cross";
  if (label === "Unverified" || label === "Agent Unverified") return "warn";
  if (
    label === "OTP Verified" ||
    label === "System Verified" ||
    label === "Agent Verified" ||
    label === "Verified"
  ) {
    return "check";
  }
  return null;
}

const VERIFICATION_LABELS = new Set([
  "OTP Verified",
  "System Verified",
  "Agent Verified",
  "Verified",
  "Unverified",
  "Agent Unverified",
  "Invalid",
]);

/** Labels returned by the shared resolver. Unknown text is ignored. */
export function readVerificationLabels(data: unknown): {
  phoneVerification?: string;
  emailVerification?: string;
} | null {
  if (!data || typeof data !== "object") return null;
  const body = data as {
    phoneVerification?: unknown;
    emailVerification?: unknown;
  };
  const phone =
    typeof body.phoneVerification === "string" &&
    VERIFICATION_LABELS.has(body.phoneVerification)
      ? body.phoneVerification
      : undefined;
  const email =
    typeof body.emailVerification === "string" &&
    VERIFICATION_LABELS.has(body.emailVerification)
      ? body.emailVerification
      : undefined;
  if (!phone && !email) return null;
  return {
    ...(phone ? { phoneVerification: phone } : {}),
    ...(email ? { emailVerification: email } : {}),
  };
}

/** Server-confirmed contact-update request stamps. Null means resolved. */
export function readContactUpdateRequestState(data: unknown): {
  phoneUpdateRequestedAt?: string | null;
  emailUpdateRequestedAt?: string | null;
} | null {
  if (!data || typeof data !== "object") return null;
  const body = data as Record<string, unknown>;
  const patch: {
    phoneUpdateRequestedAt?: string | null;
    emailUpdateRequestedAt?: string | null;
  } = {};
  if ("phoneUpdateRequestedAt" in body) {
    patch.phoneUpdateRequestedAt =
      typeof body.phoneUpdateRequestedAt === "string" ? body.phoneUpdateRequestedAt : null;
  }
  if ("emailUpdateRequestedAt" in body) {
    patch.emailUpdateRequestedAt =
      typeof body.emailUpdateRequestedAt === "string" ? body.emailUpdateRequestedAt : null;
  }
  if (!("phoneUpdateRequestedAt" in patch) && !("emailUpdateRequestedAt" in patch)) {
    return null;
  }
  return patch;
}
