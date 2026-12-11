import {
  emailVerificationTag,
  historicalEmailEvidence,
  normalizeVerificationEmail,
  normalizeVerificationPhone,
  phoneVerificationTag,
  type EmailVerificationEvidence,
} from "@/lib/crm/contact-verification";

export type ContactUpdateResolutionMethod = "AGENT" | "SYSTEM" | "OTP";

export type ContactUpdateSkipReason =
  | "not_pending"
  | "not_verified"
  | "evidence_predates_request"
  | "value_mismatch";

export type ContactUpdateResolution =
  | { resolve: false; reason: ContactUpdateSkipReason }
  | {
      resolve: true;
      method: ContactUpdateResolutionMethod;
      verifiedAt: Date;
    };

function asDate(value: Date | string | null | undefined): Date | null {
  if (!value) return null;
  const date = value instanceof Date ? value : new Date(value);
  return Number.isNaN(date.getTime()) ? null : date;
}

function afterRequest(verifiedAt: Date | null, requestedAt: Date): verifiedAt is Date {
  return verifiedAt != null && verifiedAt.getTime() > requestedAt.getTime();
}

/**
 * A pending phone request is resolved only by OTP or agent verification of
 * this phone that happened after the request.
 */
export function decidePhoneUpdateResolution(input: {
  requestedAt: Date | string | null | undefined;
  phone: string | null | undefined;
  phoneOtpVerifiedAt: Date | string | null | undefined;
  phoneVerifiedAt: Date | string | null | undefined;
  override?: string | null;
  overrideAt?: Date | string | null | undefined;
  overrideValue?: string | null;
  /** Number the OTP challenge proved. Omit when the stamp itself is the current phone. */
  otpPhone?: string | null;
}): ContactUpdateResolution {
  const requestedAt = asDate(input.requestedAt);
  if (!requestedAt) return { resolve: false, reason: "not_pending" };

  const tag = phoneVerificationTag({
    phone: input.phone,
    phoneOtpVerifiedAt: input.phoneOtpVerifiedAt,
    phoneVerifiedAt: input.phoneVerifiedAt,
    override: input.override,
    overrideAt: input.overrideAt,
    overrideValue: input.overrideValue,
  });
  if (tag !== "OTP Verified" && tag !== "Agent Verified") {
    return { resolve: false, reason: "not_verified" };
  }

  const current = normalizeVerificationPhone(input.phone ?? "");
  if (tag === "OTP Verified") {
    if (
      input.otpPhone != null &&
      input.otpPhone.trim() &&
      normalizeVerificationPhone(input.otpPhone) !== current
    ) {
      return { resolve: false, reason: "value_mismatch" };
    }
    const verifiedAt = asDate(input.phoneOtpVerifiedAt);
    if (!afterRequest(verifiedAt, requestedAt)) {
      return { resolve: false, reason: "evidence_predates_request" };
    }
    return { resolve: true, method: "OTP", verifiedAt };
  }

  if (
    input.override === "AGENT" &&
    input.overrideValue === current
  ) {
    const verifiedAt = asDate(input.overrideAt);
    if (!afterRequest(verifiedAt, requestedAt)) {
      return { resolve: false, reason: "evidence_predates_request" };
    }
    return { resolve: true, method: "AGENT", verifiedAt };
  }

  const verifiedAt = asDate(input.phoneVerifiedAt);
  if (!afterRequest(verifiedAt, requestedAt)) {
    return { resolve: false, reason: "evidence_predates_request" };
  }
  return { resolve: true, method: "AGENT", verifiedAt };
}

/**
 * A pending email request is resolved only by system or agent verification
 * of this email that happened after the request. Generic Verified does not.
 */
export function decideEmailUpdateResolution(input: {
  requestedAt: Date | string | null | undefined;
  email: string | null | undefined;
  emailVerifiedAt: Date | string | null | undefined;
  emailSystemVerifiedAt: Date | string | null | undefined;
  method: string | null | undefined;
  override?: string | null;
  overrideAt?: Date | string | null | undefined;
  overrideValue?: string | null;
  evidence?: EmailVerificationEvidence;
  evidenceAt?: Date | string | null;
  /** Set when historical evidence was checked against the current email. */
  evidenceMatchesCurrent?: boolean;
  /** Address the successful verification proved, when the caller knows it. */
  verifiedEmail?: string | null;
}): ContactUpdateResolution {
  const requestedAt = asDate(input.requestedAt);
  if (!requestedAt) return { resolve: false, reason: "not_pending" };

  const tag = emailVerificationTag({
    email: input.email,
    emailVerifiedAt: input.emailVerifiedAt,
    emailSystemVerifiedAt: input.emailSystemVerifiedAt,
    method: input.method,
    evidence: input.evidence,
    override: input.override,
    overrideAt: input.overrideAt,
    overrideValue: input.overrideValue,
  });
  if (tag !== "System Verified" && tag !== "Agent Verified") {
    return { resolve: false, reason: "not_verified" };
  }

  const current = normalizeVerificationEmail(input.email ?? "");
  if (
    input.verifiedEmail != null &&
    input.verifiedEmail.trim() &&
    normalizeVerificationEmail(input.verifiedEmail) !== current
  ) {
    return { resolve: false, reason: "value_mismatch" };
  }

  if (tag === "System Verified") {
    const systemAt = asDate(input.emailSystemVerifiedAt);
    if (afterRequest(systemAt, requestedAt)) {
      return { resolve: true, method: "SYSTEM", verifiedAt: systemAt };
    }
    if (input.evidence === "system" && input.evidenceMatchesCurrent === true) {
      const evidenceAt = asDate(input.evidenceAt);
      if (afterRequest(evidenceAt, requestedAt)) {
        return { resolve: true, method: "SYSTEM", verifiedAt: evidenceAt };
      }
    }
    return { resolve: false, reason: "evidence_predates_request" };
  }

  if (input.override === "AGENT" && input.overrideValue === current) {
    const verifiedAt = asDate(input.overrideAt);
    if (!afterRequest(verifiedAt, requestedAt)) {
      return { resolve: false, reason: "evidence_predates_request" };
    }
    return { resolve: true, method: "AGENT", verifiedAt };
  }

  if (input.method === "AGENT") {
    const verifiedAt = asDate(input.emailVerifiedAt);
    if (afterRequest(verifiedAt, requestedAt)) {
      return { resolve: true, method: "AGENT", verifiedAt };
    }
  }
  return { resolve: false, reason: "evidence_predates_request" };
}

/** Newest system-verification row that belongs to the current email. */
export function newestSystemEvidenceAt(
  rows: readonly {
    createdAt: Date;
    type: string;
    body?: string | null;
    userId?: string | null;
    meta?: unknown;
  }[],
  currentEmail: string,
  emailByLogId?: ReadonlyMap<string, string | null>,
): Date | null {
  const ordered = [...rows].sort(
    (a, b) => b.createdAt.getTime() - a.createdAt.getTime(),
  );
  for (const row of ordered) {
    if (
      historicalEmailEvidence([row], currentEmail, emailByLogId) === "system"
    ) {
      return row.createdAt;
    }
  }
  return null;
}

export function sameWorkspace(
  userWorkspaceId: string | null | undefined,
  leadWorkspaceId: string | null | undefined,
): boolean {
  return Boolean(
    userWorkspaceId &&
      leadWorkspaceId &&
      userWorkspaceId === leadWorkspaceId,
  );
}
