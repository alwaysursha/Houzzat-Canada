import { resolveStoredContactUpdateRequest } from "@/lib/agent/contact-update-request";
import { prisma } from "@/lib/prisma";
import {
  decideAgentEmailVerification,
  decideAgentPhoneVerification,
} from "@/lib/crm/contact-verification";
import { recordLeadActivityOnce } from "@/lib/crm/record-lead-activity";

export async function applyAgentContactVerification(input: {
  leadId: string;
  customerId: string;
  agentId: string;
  agentName: string | null;
  channel: "email" | "phone";
  verified: boolean;
  accountBody: string;
}): Promise<void> {
  const now = new Date();
  const user = await prisma.user.findUnique({
    where: { id: input.customerId },
    select: {
      emailVerified: true,
      emailSystemVerifiedAt: true,
      emailVerificationMethod: true,
      emailVerifiedByUserId: true,
      phoneVerifiedAt: true,
      phoneVerifiedByUserId: true,
      phoneOtpVerifiedAt: true,
    },
  });
  if (!user) return;

  if (input.channel === "email") {
    const decision = decideAgentEmailVerification({
      verified: input.verified,
      now,
      agentId: input.agentId,
      emailVerified: user.emailVerified,
      emailSystemVerifiedAt: user.emailSystemVerifiedAt,
      method: user.emailVerificationMethod,
      verifiedByUserId: user.emailVerifiedByUserId,
    });
    if (decision.action === "noop") return;
    if (decision.action !== "confirm_system" || !user.emailVerified) {
      await prisma.user.update({
        where: { id: input.customerId },
        data: decision.data,
      });
    }
    const systemConfirm = decision.action === "confirm_system" && user.emailSystemVerifiedAt;
    await recordLeadActivityOnce({
      leadId: input.leadId,
      userId: input.agentId,
      type: input.verified ? "email_agent_verified" : "contact_verification_reset",
      body: systemConfirm
        ? "Email Agent Verified"
        : input.accountBody,
      dedupeKey: input.verified
        ? systemConfirm
          ? `email-agent-confirm:${input.leadId}:${input.agentId}`
          : `email-agent:${input.leadId}:${input.agentId}:${now.toISOString()}`
        : `email-lock:${input.leadId}:${now.toISOString()}`,
      meta: {
        channel: "email",
        method: systemConfirm ? "SYSTEM" : "AGENT",
        verified: input.verified,
        agentId: input.agentId,
        agentName: input.agentName,
        workspaceNote: "account lock stays independent of system proof",
      },
    });
    if (input.verified) {
      await resolveStoredContactUpdateRequest({
        customerId: input.customerId,
        channel: "email",
      });
    }
    return;
  }

  const decision = decideAgentPhoneVerification({
    verified: input.verified,
    now,
    agentId: input.agentId,
    phoneVerifiedAt: user.phoneVerifiedAt,
    verifiedByUserId: user.phoneVerifiedByUserId,
  });
  if (decision.action === "noop") return;
  await prisma.user.update({
    where: { id: input.customerId },
    data: decision.data,
  });
  await recordLeadActivityOnce({
    leadId: input.leadId,
    userId: input.agentId,
    type: input.verified ? "phone_agent_verified" : "contact_verification_reset",
    body: input.verified ? "Cell Number Agent Verified" : input.accountBody,
    dedupeKey: input.verified
      ? `phone-agent:${input.leadId}:${input.agentId}:${now.toISOString()}`
      : `phone-agent-clear:${input.leadId}:${now.toISOString()}`,
    meta: {
      channel: "phone",
      method: "AGENT",
      verified: input.verified,
      agentId: input.agentId,
      agentName: input.agentName,
      otpRetained: Boolean(user.phoneOtpVerifiedAt),
    },
  });
  if (input.verified) {
    await resolveStoredContactUpdateRequest({
      customerId: input.customerId,
      channel: "phone",
    });
  }
}
