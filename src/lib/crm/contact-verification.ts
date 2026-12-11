/**
 * Contact verification tags. Phone and email are independent.
 * Missing contact values are never verified.
 * A populated field or a registration is not system verification.
 */

export type PhoneVerificationTag =
  | "OTP Verified"
  | "Agent Verified"
  | "Unverified";

export type EmailVerificationTag =
  | "System Verified"
  | "Agent Verified"
  | "Verified"
  | "Unverified";

export type EmailVerificationEvidence = "system" | "agent" | null;

export type EmailVerificationMethod = "SYSTEM" | "AGENT";

export const VERIFICATION_TAG_COLORS: Record<
  PhoneVerificationTag | EmailVerificationTag,
  { foreground: string; background: string }
> = {
  "OTP Verified": { foreground: "#28754D", background: "#E5F3EA" },
  "System Verified": { foreground: "#345F9C", background: "#E5EDF9" },
  "Agent Verified": { foreground: "#916B25", background: "#F5ECD9" },
  Verified: { foreground: "#3D4A57", background: "#E7EDF2" },
  Unverified: { foreground: "#777D84", background: "#EDEEF0" },
};

export function phoneVerificationTag(input: {
  phone: string | null | undefined;
  phoneOtpVerifiedAt: Date | string | null | undefined;
  phoneVerifiedAt: Date | string | null | undefined;
}): PhoneVerificationTag {
  if (!input.phone?.trim()) return "Unverified";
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
}): EmailVerificationTag {
  if (!input.email?.trim()) return "Unverified";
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
export function historicalEmailEvidence(
  rows: Array<{
    type: string;
    body?: string | null;
    userId?: string | null;
    meta?: unknown;
  }>,
): EmailVerificationEvidence {
  let system = false;
  let agent = false;
  for (const row of rows) {
    const meta = activityMeta(row.meta);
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
