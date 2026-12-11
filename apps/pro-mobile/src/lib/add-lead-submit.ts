/**
 * Interprets the production mobile lead-create response for the native sheet.
 * An email failure still means the lead was created. Duplicate matches expose
 * a lead id only when the API already decided this agent may open it.
 */

export const WELCOME_EMAIL_NOTICES = {
  sent: "Welcome Email sent",
  queued: "Welcome Email queued",
  skipped: "Lead created, no Welcome Email sent",
  failed: "Lead created, but Welcome Email could not be sent",
} as const;

export type WelcomeEmailStatus = keyof typeof WELCOME_EMAIL_NOTICES;

const DUPLICATE_MESSAGE =
  "A lead with this email or phone already exists in this workspace.";

export function welcomeEmailNotice(status: unknown): string {
  if (
    status !== "sent" &&
    status !== "queued" &&
    status !== "skipped" &&
    status !== "failed"
  ) {
    return WELCOME_EMAIL_NOTICES.skipped;
  }
  switch (status) {
    case "sent":
      return WELCOME_EMAIL_NOTICES.sent;
    case "queued":
      return WELCOME_EMAIL_NOTICES.queued;
    case "skipped":
      return WELCOME_EMAIL_NOTICES.skipped;
    case "failed":
      return WELCOME_EMAIL_NOTICES.failed;
    default: {
      const _exhaustive: never = status;
      return _exhaustive;
    }
  }
}

export function sendWelcomeEmailField(checked: boolean): {
  sendWelcomeEmail: boolean;
} {
  return { sendWelcomeEmail: checked === true };
}

export type DuplicateLeadNotice = {
  message: string;
  leadId: string | null;
};

export function readDuplicateLead(details: unknown): DuplicateLeadNotice | null {
  if (!details || typeof details !== "object") return null;
  const body = details as {
    code?: unknown;
    message?: unknown;
    matches?: unknown;
  };
  if (body.code !== "LEAD_ALREADY_EXISTS") return null;
  const message =
    typeof body.message === "string" && body.message.trim()
      ? body.message.trim()
      : DUPLICATE_MESSAGE;
  const matches = Array.isArray(body.matches) ? body.matches : [];
  let leadId: string | null = null;
  for (const match of matches) {
    if (!match || typeof match !== "object") continue;
    const id = (match as { leadId?: unknown }).leadId;
    if (typeof id === "string" && id.trim()) {
      leadId = id.trim();
      break;
    }
  }
  return { message, leadId };
}
