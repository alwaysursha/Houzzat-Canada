/**
 * Contact verification tags. Phone and email are independent.
 * Missing contact values are never verified.
 * A populated field or a registration is not system verification.
 */

export type ContactVerificationStatus =
  | "OTP Verified"
  | "System Verified"
  | "Agent Verified"
  | "Verified"
  | "Unverified"
  | "Agent Unverified"
  | "Invalid";

export type PhoneVerificationTag = ContactVerificationStatus;
export type EmailVerificationTag = ContactVerificationStatus;

export type VerificationOverride = "AGENT" | "AGENT_UNVERIFIED" | "INVALID";
export type VerificationIndicator = "check" | "warn" | "cross";

export type EmailVerificationEvidence = "system" | "agent" | null;

export type EmailVerificationMethod = "SYSTEM" | "AGENT";

export const VERIFICATION_TAG_COLORS: Record<
  PhoneVerificationTag | EmailVerificationTag,
  { foreground: string; background: string }
> = {
  "OTP Verified": { foreground: "#28754D", background: "#E4F2E9" },
  "System Verified": { foreground: "#345F9C", background: "#E5EDF9" },
  "Agent Verified": { foreground: "#28754D", background: "#E4F2E9" },
  Verified: { foreground: "#28754D", background: "#E4F2E9" },
  Unverified: { foreground: "#777D84", background: "#EDEEF0" },
  "Agent Unverified": { foreground: "#777D84", background: "#EDEEF0" },
  Invalid: { foreground: "#BC3541", background: "#FCE8E8" },
};

/** Same meanings on a dark surface. Chips keep their own background. */
export const VERIFICATION_TAG_COLORS_DARK: Record<
  PhoneVerificationTag | EmailVerificationTag,
  { foreground: string; background: string }
> = {
  "OTP Verified": { foreground: "#B7E0C8", background: "#1B3D2C" },
  "System Verified": { foreground: "#C5D7F5", background: "#1C3358" },
  "Agent Verified": { foreground: "#B7E0C8", background: "#1B3D2C" },
  Verified: { foreground: "#B7E0C8", background: "#1B3D2C" },
  Unverified: { foreground: "#C8CDD2", background: "#2C3136" },
  "Agent Unverified": { foreground: "#C8CDD2", background: "#2C3136" },
  Invalid: { foreground: "#F5C2C6", background: "#4C2428" },
};

export function verificationTagPalette(dark: boolean) {
  return dark ? VERIFICATION_TAG_COLORS_DARK : VERIFICATION_TAG_COLORS;
}

export function verificationIndicator(
  status: ContactVerificationStatus,
): VerificationIndicator {
  switch (status) {
    case "OTP Verified":
    case "System Verified":
    case "Agent Verified":
    case "Verified":
      return "check";
    case "Invalid":
      return "cross";
    case "Unverified":
    case "Agent Unverified":
      return "warn";
    default: {
      const _exhaustive: never = status;
      return _exhaustive;
    }
  }
}

export function normalizeVerificationEmail(email: string): string {
  return email.trim().toLowerCase();
}

export function normalizeVerificationPhone(phone: string): string {
  const digits = phone.replace(/\D/g, "");
  return digits.length >= 10 ? digits.slice(-10) : digits;
}

function stampMs(value: Date | string | null | undefined): number | null {
  if (!value) return null;
  const ms = new Date(value).getTime();
  return Number.isNaN(ms) ? null : ms;
}

function knownOverride(value: string | null | undefined): VerificationOverride | null {
  if (value === "AGENT" || value === "AGENT_UNVERIFIED" || value === "INVALID") {
    return value;
  }
  return null;
}

function overrideLabel(override: VerificationOverride): ContactVerificationStatus {
  switch (override) {
    case "AGENT":
      return "Agent Verified";
    case "AGENT_UNVERIFIED":
      return "Agent Unverified";
    case "INVALID":
      return "Invalid";
    default: {
      const _exhaustive: never = override;
      return _exhaustive;
    }
  }
}

export function phoneVerificationTag(input: {
  phone: string | null | undefined;
  phoneOtpVerifiedAt: Date | string | null | undefined;
  phoneVerifiedAt: Date | string | null | undefined;
  override?: string | null;
  overrideAt?: Date | string | null | undefined;
  overrideValue?: string | null;
}): PhoneVerificationTag {
  if (!input.phone?.trim()) return "Unverified";
  const current = normalizeVerificationPhone(input.phone);
  const override = knownOverride(input.override);
  const otpMs = stampMs(input.phoneOtpVerifiedAt);
  const overrideMs = stampMs(input.overrideAt);
  const newerOtp = otpMs != null && overrideMs != null && otpMs > overrideMs;
  if (override && input.overrideValue === current && !newerOtp) {
    return overrideLabel(override);
  }
  if (input.phoneOtpVerifiedAt) return "OTP Verified";
  if (input.phoneVerifiedAt) return "Agent Verified";
  return "Unverified";
}

export function emailVerificationTag(input: {
  email: string | null | undefined;
  emailVerifiedAt: Date | string | null | undefined;
  emailSystemVerifiedAt: Date | string | null | undefined;
  method: string | null | undefined;
  evidence?: EmailVerificationEvidence;
  override?: string | null;
  overrideAt?: Date | string | null | undefined;
  overrideValue?: string | null;
}): EmailVerificationTag {
  if (!input.email?.trim()) return "Unverified";
  const current = normalizeVerificationEmail(input.email);
  const override = knownOverride(input.override);
  const systemMs = stampMs(input.emailSystemVerifiedAt);
  const overrideMs = stampMs(input.overrideAt);
  const newerSystem =
    systemMs != null && overrideMs != null && systemMs > overrideMs;
  if (override && input.overrideValue === current && !newerSystem) {
    return overrideLabel(override);
  }
  if (
    input.emailSystemVerifiedAt ||
    input.method === "SYSTEM" ||
    input.evidence === "system"
  ) {
    return "System Verified";
  }
  if (input.method === "AGENT" || input.evidence === "agent") {
    return "Agent Verified";
  }
  if (input.emailVerifiedAt) return "Verified";
  return "Unverified";
}

function activityMeta(meta: unknown): Record<string, unknown> | null {
  if (meta && typeof meta === "object" && !Array.isArray(meta)) {
    return meta as Record<string, unknown>;
  }
  return null;
}

/**
 * Read-time evidence only. Does not write a method onto historical rows.
 * System evidence wins when both a system event and an agent event exist.
 */
function evidenceAddress(
  meta: Record<string, unknown> | null,
  emailByLogId?: ReadonlyMap<string, string | null>,
): string | null {
  const direct =
    (typeof meta?.email === "string" && meta.email) ||
    (typeof meta?.toEmail === "string" && meta.toEmail) ||
    "";
  if (direct.trim()) return normalizeVerificationEmail(direct);
  const logId = typeof meta?.emailLogId === "string" ? meta.emailLogId.trim() : "";
  const logged = logId ? emailByLogId?.get(logId) : null;
  return logged?.trim() ? normalizeVerificationEmail(logged) : null;
}

export function historicalEmailEvidence(
  rows: Array<{
    type: string;
    body?: string | null;
    userId?: string | null;
    meta?: unknown;
  }>,
  currentEmail?: string | null,
  emailByLogId?: ReadonlyMap<string, string | null>,
): EmailVerificationEvidence {
  const requireAddress = currentEmail !== undefined;
  const current = requireAddress
    ? currentEmail?.trim()
      ? normalizeVerificationEmail(currentEmail)
      : ""
    : null;
  if (requireAddress && !current) return null;

  let system = false;
  let agent = false;
  for (const row of rows) {
    const meta = activityMeta(row.meta);
    if (requireAddress && evidenceAddress(meta, emailByLogId) !== current) {
      continue;
    }
    const source = typeof meta?.source === "string" ? meta.source : "";
    const channel = typeof meta?.channel === "string" ? meta.channel : "";
    if (
      row.type === "email_system_verified" ||
      source === "email_open" ||
      row.body === "Email Verified by the System"
    ) {
      system = true;
    }
    if (row.type === "email_agent_verified") agent = true;
    if (
      row.type === "contact_verify" &&
      channel === "email" &&
      meta?.verified === true &&
      row.userId &&
      source !== "email_open"
    ) {
      agent = true;
    }
  }
  if (system) return "system";
  if (agent) return "agent";
  return null;
}

/**
 * History is only needed when a verified email has no stored method.
 * A known OTP, system, or agent method is never replaced by history.
 * Missing history stays generic Verified. It is not upgraded.
 */
export function emailVerificationNeedsHistory(input: {
  email: string | null | undefined;
  emailVerifiedAt: Date | string | null | undefined;
  emailSystemVerifiedAt: Date | string | null | undefined;
  method: string | null | undefined;
  override?: string | null;
}): boolean {
  return (
    Boolean(input.email?.trim()) &&
    !knownOverride(input.override) &&
    Boolean(input.emailVerifiedAt) &&
    !input.emailSystemVerifiedAt &&
    input.method !== "SYSTEM" &&
    input.method !== "AGENT"
  );
}

export function evidenceByLeadId(
  rows: Array<{
    leadId: string;
    type: string;
    body?: string | null;
    userId?: string | null;
    meta?: unknown;
  }>,
  options?: {
    /** Current email for each lead. When set, evidence must match that address. */
    emailByLeadId?: ReadonlyMap<string, string | null | undefined>;
    /** LeadEmailLog.id → recipient, for older rows that store only emailLogId. */
    emailByLogId?: ReadonlyMap<string, string | null>;
  },
): Map<string, EmailVerificationEvidence> {
  const grouped = new Map<string, typeof rows>();
  for (const row of rows) {
    const list = grouped.get(row.leadId) ?? [];
    if (list.length >= 40) continue;
    list.push(row);
    grouped.set(row.leadId, list);
  }
  const evidence = new Map<string, EmailVerificationEvidence>();
  for (const [leadId, list] of grouped) {
    if (options?.emailByLeadId) {
      evidence.set(
        leadId,
        historicalEmailEvidence(
          list,
          options.emailByLeadId.get(leadId) ?? "",
          options.emailByLogId,
        ),
      );
    } else {
      evidence.set(leadId, historicalEmailEvidence(list));
    }
  }
  return evidence;
}

export type AgentEmailDecision =
  | { action: "noop" }
  | {
      action: "confirm_system";
      data: { emailVerified: Date };
    }
  | {
      action: "verify_agent";
      data: {
        emailVerified: Date;
        emailVerificationMethod: "AGENT";
        emailVerifiedByUserId: string;
      };
    }
  | {
      action: "lock";
      data: {
        emailVerified: null;
        emailVerificationMethod: EmailVerificationMethod | null;
        emailVerifiedByUserId: null;
      };
    };

/**
 * Agent account lock stays on emailVerified.
 * System proof (emailSystemVerifiedAt / method SYSTEM) is not cleared or replaced.
 */
export function decideAgentEmailVerification(input: {
  verified: boolean;
  now: Date;
  agentId: string;
  emailVerified: Date | null;
  emailSystemVerifiedAt: Date | null;
  method: string | null;
  verifiedByUserId: string | null;
}): AgentEmailDecision {
  const systemHeld =
    input.method === "SYSTEM" || input.emailSystemVerifiedAt != null;

  if (input.verified) {
    if (systemHeld) {
      return {
        action: "confirm_system",
        data: { emailVerified: input.emailVerified ?? input.now },
      };
    }
    if (
      input.method === "AGENT" &&
      input.emailVerified &&
      input.verifiedByUserId === input.agentId
    ) {
      return { action: "noop" };
    }
    return {
      action: "verify_agent",
      data: {
        emailVerified: input.now,
        emailVerificationMethod: "AGENT",
        emailVerifiedByUserId: input.agentId,
      },
    };
  }

  if (!input.emailVerified && input.method !== "AGENT") return { action: "noop" };
  return {
    action: "lock",
    data: {
      emailVerified: null,
      emailVerificationMethod: systemHeld ? "SYSTEM" : null,
      emailVerifiedByUserId: null,
    },
  };
}

export type AgentPhoneDecision =
  | { action: "noop" }
  | {
      action: "verify";
      data: { phoneVerifiedAt: Date; phoneVerifiedByUserId: string };
    }
  | {
      action: "clear";
      data: { phoneVerifiedAt: null; phoneVerifiedByUserId: null };
    };

/** Agent phone confirmation never writes or clears phoneOtpVerifiedAt. */
export function decideAgentPhoneVerification(input: {
  verified: boolean;
  now: Date;
  agentId: string;
  phoneVerifiedAt: Date | null;
  verifiedByUserId: string | null;
}): AgentPhoneDecision {
  if (input.verified) {
    if (input.phoneVerifiedAt && input.verifiedByUserId === input.agentId) {
      return { action: "noop" };
    }
    return {
      action: "verify",
      data: {
        phoneVerifiedAt: input.now,
        phoneVerifiedByUserId: input.agentId,
      },
    };
  }
  if (!input.phoneVerifiedAt) return { action: "noop" };
  return {
    action: "clear",
    data: { phoneVerifiedAt: null, phoneVerifiedByUserId: null },
  };
}
