import { prisma } from "@/lib/prisma";
import {
  leadIdForCustomer,
  recordLeadActivityOnce,
} from "@/lib/crm/record-lead-activity";

export async function recordPhoneOtpVerifiedActivity(userId: string): Promise<void> {
  try {
    const [user, lead] = await Promise.all([
      prisma.user.findUnique({
        where: { id: userId },
        select: { phoneE164: true },
      }),
      leadIdForCustomer(userId),
    ]);
    if (!lead || !user?.phoneE164) return;
    await recordLeadActivityOnce({
      leadId: lead.id,
      userId,
      type: "phone_otp_verified",
      body: "Cell Number OTP Verified",
      dedupeKey: `phone-otp:${userId}:${user.phoneE164}`,
      meta: {
        channel: "phone",
        method: "OTP",
        workspaceId: lead.workspaceId,
      },
    });
  } catch (error) {
    console.error("[crm] phone otp activity failed", error instanceof Error ? error.name : "error");
  }
}

export async function recordEmailSystemVerifiedActivity(input: {
  userId: string;
  email: string;
}): Promise<void> {
  try {
    const lead = await leadIdForCustomer(input.userId);
    if (!lead) return;
    await recordLeadActivityOnce({
      leadId: lead.id,
      userId: input.userId,
      type: "email_system_verified",
      body: "Email System Verified",
      dedupeKey: `email-system:${input.userId}:${input.email.trim().toLowerCase()}`,
      meta: {
        channel: "email",
        method: "SYSTEM",
        email: input.email.trim().toLowerCase(),
        workspaceId: lead.workspaceId,
      },
    });
  } catch (error) {
    console.error("[crm] email verification activity failed", error instanceof Error ? error.name : "error");
  }
}

export async function recordContactVerificationReset(input: {
  leadId: string;
  actorUserId?: string | null;
  channel: "email" | "phone";
  valueKey: string;
}): Promise<void> {
  try {
    await recordLeadActivityOnce({
      leadId: input.leadId,
      userId: input.actorUserId ?? null,
      type: "contact_verification_reset",
      body: "Contact Verification Reset",
      dedupeKey: `contact-reset:${input.leadId}:${input.channel}:${input.valueKey}`,
      meta: { channel: input.channel },
    });
  } catch (error) {
    console.error("[crm] verification reset activity failed", error instanceof Error ? error.name : "error");
  }
}
