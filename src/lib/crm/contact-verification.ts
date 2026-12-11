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
  | "Unverified";

export type EmailVerificationMethod = "SYSTEM" | "AGENT";

export const VERIFICATION_TAG_COLORS: Record<
  PhoneVerificationTag | EmailVerificationTag,
  { foreground: string; background: string }
> = {
  "OTP Verified": { foreground: "#28754D", background: "#E5F3EA" },
  "System Verified": { foreground: "#345F9C", background: "#E5EDF9" },
  "Agent Verified": { foreground: "#916B25", background: "#F5ECD9" },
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
}): EmailVerificationTag {
  if (!input.email?.trim()) return "Unverified";
  if (input.emailSystemVerifiedAt || input.method === "SYSTEM") {
    return "System Verified";
  }
  if (input.method === "AGENT" || input.emailVerifiedAt) {
    return "Agent Verified";
  }
  return "Unverified";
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
