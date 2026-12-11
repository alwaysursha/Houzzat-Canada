import {
  requestCustomerContactUpdate,
  resolveStoredContactUpdateRequest,
} from "@/lib/agent/contact-update-request";
import {
  normalizeVerificationEmail,
  normalizeVerificationPhone,
  phoneVerificationTag,
  type ContactVerificationStatus,
  type VerificationOverride,
} from "@/lib/crm/contact-verification";
import { prisma } from "@/lib/prisma";
import { resolveEmailVerificationLabel } from "@/lib/crm/resolve-email-verification";

export type VerificationAction = "verified" | "unverified" | "invalid";

function overrideFor(action: VerificationAction): VerificationOverride {
  switch (action) {
    case "verified":
      return "AGENT";
    case "unverified":
      return "AGENT_UNVERIFIED";
    case "invalid":
      return "INVALID";
    default: {
      const _exhaustive: never = action;
      return _exhaustive;
    }
  }
}

const userSelect = {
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

export async function applyVerificationOverride(input: {
  leadId: string;
  customerId: string;
  agentId: string;
  channel: "email" | "phone";
  action: VerificationAction;
  reason?: string | null;
}): Promise<{
  unchanged: boolean;
  phoneVerification: ContactVerificationStatus;
  emailVerification: ContactVerificationStatus;
  phoneUpdateRequestedAt: string | null;
  emailUpdateRequestedAt: string | null;
  updateRequest: "requested" | "already_pending" | "not_applicable";
}> {
  const before = await prisma.user.findUnique({
    where: { id: input.customerId },
    select: userSelect,
  });
  if (!before) throw new Error("Customer not found");

  const next = overrideFor(input.action);
  const now = new Date();
  const reason = input.reason?.trim() || null;
  const phoneValue = before.phone
    ? normalizeVerificationPhone(before.phone)
    : "";
  const emailValue = before.email
    ? normalizeVerificationEmail(before.email)
    : "";
  const targetValue = input.channel === "phone" ? phoneValue : emailValue;
  const currentOverride =
    input.channel === "phone"
      ? before.phoneVerificationOverride
      : before.emailVerificationOverride;
  const currentValue =
    input.channel === "phone"
      ? before.phoneVerificationOverrideValue
      : before.emailVerificationOverrideValue;

  const previous =
    input.channel === "phone"
      ? phoneVerificationTag({
          phone: before.phone,
          phoneOtpVerifiedAt: before.phoneOtpVerifiedAt,
          phoneVerifiedAt: before.phoneVerifiedAt,
          override: before.phoneVerificationOverride,
          overrideAt: before.phoneVerificationOverrideAt,
          overrideValue: before.phoneVerificationOverrideValue,
        })
      : await resolveEmailVerificationLabel({
          leadId: input.leadId,
          email: before.email,
          emailVerifiedAt: before.emailVerified,
          emailSystemVerifiedAt: before.emailSystemVerifiedAt,
          method: before.emailVerificationMethod,
          override: before.emailVerificationOverride,
          overrideAt: before.emailVerificationOverrideAt,
          overrideValue: before.emailVerificationOverrideValue,
        });

  if (!targetValue) {
    return present(before, input.leadId, "not_applicable", true);
  }

  if (currentOverride === next && currentValue === targetValue) {
    if (input.action === "verified") {
      await resolveStoredContactUpdateRequest({
        customerId: input.customerId,
        channel: input.channel,
      });
      const current = await prisma.user.findUnique({
        where: { id: input.customerId },
        select: userSelect,
      });
      return present(current ?? before, input.leadId, "not_applicable", true);
    }
    return present(before, input.leadId, "not_applicable", true);
  }

  const data =
    input.channel === "phone"
      ? {
          phoneVerificationOverride: next,
          phoneVerificationOverrideAt: now,
          phoneVerificationOverrideByUserId: input.agentId,
          phoneVerificationOverrideValue: targetValue,
          phoneInvalidReason: next === "INVALID" ? reason : null,
        }
      : {
          emailVerificationOverride: next,
          emailVerificationOverrideAt: now,
          emailVerificationOverrideByUserId: input.agentId,
          emailVerificationOverrideValue: targetValue,
          emailInvalidReason: next === "INVALID" ? reason : null,
        };

  const written = await prisma.user.updateMany({
    where: {
      id: input.customerId,
      OR: [
        {
          ...(input.channel === "phone"
            ? { phoneVerificationOverride: { not: next } }
            : { emailVerificationOverride: { not: next } }),
        },
        {
          ...(input.channel === "phone"
            ? { phoneVerificationOverrideValue: { not: targetValue } }
            : { emailVerificationOverrideValue: { not: targetValue } }),
        },
        {
          ...(input.channel === "phone"
            ? { phoneVerificationOverride: null }
            : { emailVerificationOverride: null }),
        },
      ],
    },
    data,
  });

  if (written.count === 0) {
    if (input.action === "verified") {
      await resolveStoredContactUpdateRequest({
        customerId: input.customerId,
        channel: input.channel,
      });
      const current = await prisma.user.findUnique({
        where: { id: input.customerId },
        select: userSelect,
      });
      return present(current ?? before, input.leadId, "not_applicable", true);
    }
    return present(before, input.leadId, "not_applicable", true);
  }

  const resolution =
    input.action === "verified"
      ? await resolveStoredContactUpdateRequest({
          customerId: input.customerId,
          channel: input.channel,
        })
      : null;
  const pendingBefore =
    input.channel === "phone"
      ? before.phoneUpdateRequestedAt
      : before.emailUpdateRequestedAt;
  const resolved =
    resolution?.changed && resolution.decision.resolve
      ? resolution.decision
      : null;

  const nextLabel =
    input.channel === "phone"
      ? phoneVerificationTag({
          phone: before.phone,
          phoneOtpVerifiedAt: before.phoneOtpVerifiedAt,
          phoneVerifiedAt: before.phoneVerifiedAt,
          override: next,
          overrideAt: now,
          overrideValue: targetValue,
        })
      : await resolveEmailVerificationLabel({
          leadId: input.leadId,
          email: before.email,
          emailVerifiedAt: before.emailVerified,
          emailSystemVerifiedAt: before.emailSystemVerifiedAt,
          method: before.emailVerificationMethod,
          override: next,
          overrideAt: now,
          overrideValue: targetValue,
        });

  await prisma.leadActivity.create({
    data: {
      leadId: input.leadId,
      userId: input.agentId,
      type: "verification_override",
      body: `${input.channel === "phone" ? "Cell number" : "Email"} ${previous} → ${nextLabel}`,
      meta: {
        channel: input.channel,
        previous,
        next: nextLabel,
        reason,
        contactValue: targetValue,
        ...(resolved
          ? {
              contactUpdateResolved: true,
              resolutionMethod: resolved.method,
              resolvedAt: resolved.verifiedAt.toISOString(),
              resolvedByUserId: input.agentId,
              ...(pendingBefore
                ? { requestedAt: pendingBefore.toISOString() }
                : {}),
            }
          : {}),
      },
    },
  });

  let updateRequest: "requested" | "already_pending" | "not_applicable" =
    "not_applicable";
  if (input.action === "invalid") {
    const pending =
      input.channel === "phone"
        ? before.phoneUpdateRequestedAt
        : before.emailUpdateRequestedAt;
    if (pending) {
      updateRequest = "already_pending";
    } else {
      await requestCustomerContactUpdate({
        leadId: input.leadId,
        customerId: input.customerId,
        actorUserId: input.agentId,
        channel: input.channel,
      });
      updateRequest = "requested";
    }
  }

  const after = await prisma.user.findUnique({
    where: { id: input.customerId },
    select: userSelect,
  });
  return present(after ?? before, input.leadId, updateRequest, false);
}

async function present(
  user: {
    email: string | null;
    phone: string | null;
    emailVerified: Date | null;
    emailSystemVerifiedAt: Date | null;
    emailVerificationMethod: string | null;
    emailVerificationOverride: string | null;
    emailVerificationOverrideAt: Date | null;
    emailVerificationOverrideValue: string | null;
    phoneOtpVerifiedAt: Date | null;
    phoneVerifiedAt: Date | null;
    phoneVerificationOverride: string | null;
    phoneVerificationOverrideAt: Date | null;
    phoneVerificationOverrideValue: string | null;
    phoneUpdateRequestedAt: Date | null;
    emailUpdateRequestedAt: Date | null;
  },
  leadId: string,
  updateRequest: "requested" | "already_pending" | "not_applicable",
  unchanged: boolean,
) {
  return {
    unchanged,
    phoneVerification: phoneVerificationTag({
      phone: user.phone,
      phoneOtpVerifiedAt: user.phoneOtpVerifiedAt,
      phoneVerifiedAt: user.phoneVerifiedAt,
      override: user.phoneVerificationOverride,
      overrideAt: user.phoneVerificationOverrideAt,
      overrideValue: user.phoneVerificationOverrideValue,
    }),
    emailVerification: await resolveEmailVerificationLabel({
      leadId,
      email: user.email,
      emailVerifiedAt: user.emailVerified,
      emailSystemVerifiedAt: user.emailSystemVerifiedAt,
      method: user.emailVerificationMethod,
      override: user.emailVerificationOverride,
      overrideAt: user.emailVerificationOverrideAt,
      overrideValue: user.emailVerificationOverrideValue,
    }),
    phoneUpdateRequestedAt: user.phoneUpdateRequestedAt?.toISOString() ?? null,
    emailUpdateRequestedAt: user.emailUpdateRequestedAt?.toISOString() ?? null,
    updateRequest,
  };
}
