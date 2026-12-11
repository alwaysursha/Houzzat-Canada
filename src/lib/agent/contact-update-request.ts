import { scheduleCustomerContactRequestNotice } from "@/lib/account/contact-update-notify";
import {
  decideEmailUpdateResolution,
  decidePhoneUpdateResolution,
  type ContactUpdateResolution,
} from "@/lib/agent/contact-update-resolution";
import type { EmailVerificationEvidence } from "@/lib/crm/contact-verification";
import { prisma } from "@/lib/prisma";

export type ContactUpdateChannel = "email" | "phone";

type ContactUpdateWriter = {
  user: {
    update: (args: {
      where: { id: string };
      data: {
        emailUpdateRequestedAt?: Date;
        phoneUpdateRequestedAt?: Date;
      };
    }) => Promise<unknown>;
  };
  leadActivity: {
    create: (args: {
      data: {
        leadId: string;
        userId: string;
        type: "contact_update_request";
        body: string;
        meta: { channel: ContactUpdateChannel; requestedAt: string };
      };
    }) => Promise<unknown>;
  };
};

export function contactUpdateRequestBody(channel: ContactUpdateChannel): string {
  const channelLabel = channel === "phone" ? "phone number" : "email";
  return `Agent requested customer to provide the correct ${channelLabel}`;
}

/**
 * CRM writes for an agent "request the correct contact" action.
 * Does not send email or push. Callers schedule that after the surrounding
 * database work commits.
 */
export async function recordCustomerContactUpdateRequest(
  db: ContactUpdateWriter,
  input: {
    leadId: string;
    customerId: string;
    actorUserId: string;
    channel: ContactUpdateChannel;
    requestedAt: Date;
  },
): Promise<void> {
  if (input.channel === "email") {
    await db.user.update({
      where: { id: input.customerId },
      data: { emailUpdateRequestedAt: input.requestedAt },
    });
  } else {
    await db.user.update({
      where: { id: input.customerId },
      data: { phoneUpdateRequestedAt: input.requestedAt },
    });
  }

  await db.leadActivity.create({
    data: {
      leadId: input.leadId,
      userId: input.actorUserId,
      type: "contact_update_request",
      body: contactUpdateRequestBody(input.channel),
      meta: {
        channel: input.channel,
        requestedAt: input.requestedAt.toISOString(),
      },
    },
  });
}

/**
 * Standalone reminder: write the request, then notify the customer.
 * Used by the web and mobile contact-reminder routes.
 */
export async function requestCustomerContactUpdate(input: {
  leadId: string;
  customerId: string;
  actorUserId: string;
  channel: ContactUpdateChannel;
}): Promise<{ ok: true; channel: ContactUpdateChannel; requestedAt: string }> {
  const requestedAt = new Date();
  await recordCustomerContactUpdateRequest(prisma, {
    ...input,
    requestedAt,
  });
  scheduleCustomerContactRequestNotice({
    customerId: input.customerId,
    leadId: input.leadId,
    channel: input.channel,
    actorUserId: input.actorUserId,
  });
  return {
    ok: true,
    channel: input.channel,
    requestedAt: requestedAt.toISOString(),
  };
}

const resolutionSelect = {
  email: true,
  phone: true,
  emailVerified: true,
  emailSystemVerifiedAt: true,
  emailVerificationMethod: true,
  emailVerificationOverride: true,
  emailVerificationOverrideAt: true,
  emailVerificationOverrideValue: true,
  phoneOtpVerifiedAt: true,
  phoneVerifiedAt: true,
  phoneVerificationOverride: true,
  phoneVerificationOverrideAt: true,
  phoneVerificationOverrideValue: true,
  phoneUpdateRequestedAt: true,
  emailUpdateRequestedAt: true,
} as const;

export type StoredContactUpdateResolution = {
  changed: boolean;
  decision: ContactUpdateResolution;
};

/**
 * Clear one channel's pending contact-update timestamp when that current
 * value was successfully verified after the request. Does not write activity,
 * send email, or change verification evidence.
 */
export async function resolveStoredContactUpdateRequest(input: {
  customerId: string;
  channel: ContactUpdateChannel;
  otpPhone?: string | null;
  verifiedEmail?: string | null;
  evidence?: EmailVerificationEvidence;
  evidenceAt?: Date | null;
  evidenceMatchesCurrent?: boolean;
}): Promise<StoredContactUpdateResolution> {
  const user = await prisma.user.findUnique({
    where: { id: input.customerId },
    select: resolutionSelect,
  });
  if (!user) {
    return { changed: false, decision: { resolve: false, reason: "not_pending" } };
  }

  const decision =
    input.channel === "phone"
      ? decidePhoneUpdateResolution({
          requestedAt: user.phoneUpdateRequestedAt,
          phone: user.phone,
          phoneOtpVerifiedAt: user.phoneOtpVerifiedAt,
          phoneVerifiedAt: user.phoneVerifiedAt,
          override: user.phoneVerificationOverride,
          overrideAt: user.phoneVerificationOverrideAt,
          overrideValue: user.phoneVerificationOverrideValue,
          otpPhone: input.otpPhone,
        })
      : decideEmailUpdateResolution({
          requestedAt: user.emailUpdateRequestedAt,
          email: user.email,
          emailVerifiedAt: user.emailVerified,
          emailSystemVerifiedAt: user.emailSystemVerifiedAt,
          method: user.emailVerificationMethod,
          override: user.emailVerificationOverride,
          overrideAt: user.emailVerificationOverrideAt,
          overrideValue: user.emailVerificationOverrideValue,
          evidence: input.evidence,
          evidenceAt: input.evidenceAt,
          evidenceMatchesCurrent: input.evidenceMatchesCurrent,
          verifiedEmail: input.verifiedEmail,
        });

  if (!decision.resolve) return { changed: false, decision };

  const written =
    input.channel === "phone"
      ? await prisma.user.updateMany({
          where: {
            id: input.customerId,
            phoneUpdateRequestedAt: { lt: decision.verifiedAt },
          },
          data: { phoneUpdateRequestedAt: null },
        })
      : await prisma.user.updateMany({
          where: {
            id: input.customerId,
            emailUpdateRequestedAt: { lt: decision.verifiedAt },
          },
          data: { emailUpdateRequestedAt: null },
        });

  return { changed: written.count > 0, decision };
}
