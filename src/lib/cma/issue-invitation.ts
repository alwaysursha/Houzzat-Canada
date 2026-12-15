/**
 * Binds a lead's existing consumer to a CMA and optionally delivers an invitation.
 * Does not verify email, accept terms, or attach the report PDF.
 */

import type { Prisma } from "@prisma/client";
import { SITE_URL } from "@/lib/constants";
import { recordLeadActivityOnce } from "@/lib/crm/record-lead-activity";
import { prisma } from "@/lib/prisma";
import { cmaShareText, cmaShareUrl, cmaWhatsAppHref } from "@/lib/cma/studio-share";
import {
  buildShareGrant,
  readShareGrant,
  type ShareGrant,
} from "@/lib/cma/share-grant";
import { parseSubjectSnapshot, type CmaSubjectSnapshot } from "@/lib/cma/schema";
import type { AgentOrgContext } from "@/lib/agent";
import { sendAgentLeadChatMessage } from "@/lib/conversations/agent-conversation-send";
import { sendAgentLeadSmsMessage } from "@/lib/conversations/agent-conversation-sms";
import { publishDeliveredRevision } from "@/lib/cma/published-revision";
import { sendCmaEmailToLead } from "@/lib/cma/send-cma-email";

export type InvitationChannel = "email" | "sms" | "whatsapp" | "chat" | "link";

export type IssuedInvitation = {
  ok: true;
  leadId: string;
  url: string;
  expiresAt: string;
  text: string;
  whatsAppHref: string | null;
};

export type InvitationFailure = {
  ok: false;
  status: number;
  message: string;
};

function withGrant(snapshot: CmaSubjectSnapshot, grant: ShareGrant): CmaSubjectSnapshot {
  return { ...snapshot, shareGrant: grant };
}

export async function recordCmaCreated(input: {
  leadId: string;
  reportId: string;
  actorUserId: string;
}): Promise<void> {
  await recordLeadActivityOnce({
    leadId: input.leadId,
    userId: input.actorUserId,
    type: "cma_created",
    body: "CMA created for this lead.",
    dedupeKey: `cma-created:${input.reportId}`,
  });
}

export async function recordCmaTimeline(input: {
  leadId: string;
  actorUserId: string;
  type: "cma_invitation_sent" | "cma_viewed" | "cma_invitation_renewed" | "cma_invitation_revoked";
  body: string;
  dedupeKey?: string;
}): Promise<void> {
  if (input.dedupeKey) {
    await recordLeadActivityOnce({
      leadId: input.leadId,
      userId: input.actorUserId,
      type: input.type,
      body: input.body,
      dedupeKey: input.dedupeKey,
    });
    return;
  }
  await prisma.leadActivity.create({
    data: {
      leadId: input.leadId,
      userId: input.actorUserId,
      type: input.type,
      body: input.body,
    },
  });
}

export async function markAuthorizedCmaView(input: {
  reportId: string;
  leadId: string;
  snapshot: CmaSubjectSnapshot;
  viewerId: string;
}): Promise<void> {
  const grant = readShareGrant(input.snapshot);
  if (!grant || grant.viewedAt) return;
  const viewedAt = new Date().toISOString();
  await prisma.cmaReport.update({
    where: { id: input.reportId },
    data: {
      subjectSnapshot: {
        ...input.snapshot,
        shareGrant: { ...grant, viewedAt },
      } as unknown as Prisma.InputJsonValue,
    },
  });
  await recordCmaTimeline({
    leadId: input.leadId,
    actorUserId: input.viewerId,
    type: "cma_viewed",
    body: "CMA opened by the authorized recipient.",
    dedupeKey: `cma-view:${input.reportId}`,
  });
}

export async function issueCmaInvitation(input: {
  reportId: string;
  workspaceId: string;
  actorUserId: string;
  renewOnly?: boolean;
  now?: Date;
}): Promise<IssuedInvitation | InvitationFailure> {
  const report = await prisma.cmaReport.findFirst({
    where: { id: input.reportId, workspaceId: input.workspaceId },
  });
  if (!report?.workspaceId) {
    return { ok: false, status: 404, message: "CMA not found" };
  }
  if (!report.leadId) {
    return {
      ok: false,
      status: 400,
      message: "Attach a lead before sending a client invitation.",
    };
  }
  const lead = await prisma.lead.findFirst({
    where: { id: report.leadId, workspaceId: input.workspaceId },
    select: {
      id: true,
      customer: {
        select: { id: true, workspaceId: true, role: true, phoneE164: true },
      },
    },
  });
  if (!lead?.customer) {
    return {
      ok: false,
      status: 400,
      message: "This lead has no consumer account to invite.",
    };
  }
  if (lead.customer.workspaceId !== input.workspaceId) {
    return { ok: false, status: 404, message: "CMA not found" };
  }
  if (lead.customer.role !== "BUYER" && lead.customer.role !== "SELLER") {
    return {
      ok: false,
      status: 400,
      message: "The lead account is not a consumer account.",
    };
  }
  const snapshot = parseSubjectSnapshot(report.subjectSnapshot);
  if (!snapshot) {
    return { ok: false, status: 404, message: "CMA not found" };
  }
  const existing = readShareGrant(snapshot);
  if (input.renewOnly && (!existing || existing.leadId !== lead.id || existing.recipientUserId !== lead.customer.id)) {
    return {
      ok: false,
      status: 400,
      message: "Send an invitation before renewing access.",
    };
  }
  const now = input.now ?? new Date();
  const grant = buildShareGrant({
    recipientUserId: lead.customer.id,
    leadId: lead.id,
    now,
    viewedAt: existing?.recipientUserId === lead.customer.id ? existing.viewedAt : undefined,
  });
  await prisma.cmaReport.update({
    where: { id: report.id },
    data: {
      revokedAt: null,
      subjectSnapshot: withGrant(snapshot, grant) as unknown as Prisma.InputJsonValue,
    },
  });
  const url = cmaShareUrl(SITE_URL, report.token);
  const address = report.subjectAddress ?? report.city;
  if (input.renewOnly) {
    await recordCmaTimeline({
      leadId: lead.id,
      actorUserId: input.actorUserId,
      type: "cma_invitation_renewed",
      body: "CMA invitation renewed for seven days.",
    });
  }
  return {
    ok: true,
    leadId: lead.id,
    url,
    expiresAt: grant.expiresAt,
    text: cmaShareText(address, url),
    whatsAppHref: cmaWhatsAppHref({
      url,
      address,
      phone: lead.customer.phoneE164,
    }),
  };
}

export async function deliverCmaInvitation(input: {
  channel: InvitationChannel;
  issued: IssuedInvitation;
  actor: AgentOrgContext;
}): Promise<{ ok: true; message: string } | InvitationFailure> {
  const channelLabel = channelName(input.channel);
  if (input.channel === "link" || input.channel === "whatsapp") {
    await recordCmaTimeline({
      leadId: input.issued.leadId,
      actorUserId: input.actor.user.id,
      type: "cma_invitation_sent",
      body: `CMA invitation prepared for ${channelLabel}.`,
    });
    return {
      ok: true,
      message:
        input.channel === "whatsapp"
          ? "WhatsApp invitation is ready. It contains the secure link only."
          : "Invitation link copied. It does not include sold prices.",
    };
  }
  if (input.channel === "chat") {
    const sent = await sendAgentLeadChatMessage(
      prisma,
      input.actor,
      input.issued.leadId,
      input.issued.text,
    );
    if (!sent.ok) {
      return { ok: false, status: 400, message: "The CRM chat invitation could not be sent." };
    }
  }
  if (input.channel === "sms") {
    const sent = await sendAgentLeadSmsMessage(
      prisma,
      input.actor,
      input.issued.leadId,
      input.issued.text,
    );
    if (!sent.ok) {
      return {
        ok: false,
        status: 400,
        message: "The SMS invitation could not be sent. Check the lead phone and messaging setup.",
      };
    }
  }
  if (input.channel !== "email") {
    await recordCmaTimeline({
      leadId: input.issued.leadId,
      actorUserId: input.actor.user.id,
      type: "cma_invitation_sent",
      body: `CMA invitation sent by ${channelLabel}.`,
    });
  }
  return { ok: true, message: `Invitation sent by ${channelLabel}.` };
}

export async function handleCmaInvitation(input: {
  actor: AgentOrgContext;
  reportId: string;
  channel: InvitationChannel;
  renewOnly?: boolean;
}): Promise<
  | { ok: true; message: string; url: string; expiresAt: string; whatsAppHref: string | null }
  | InvitationFailure
> {
  if (!input.actor.workspaceId || !input.actor.workspaceRole) {
    return { ok: false, status: 403, message: "Workspace required." };
  }
  const issued = await issueCmaInvitation({
    reportId: input.reportId,
    workspaceId: input.actor.workspaceId,
    actorUserId: input.actor.user.id,
    renewOnly: input.renewOnly,
  });
  if (!issued.ok) return issued;
  if (input.renewOnly) {
    return {
      ok: true,
      message: "Access renewed for seven days.",
      url: issued.url,
      expiresAt: issued.expiresAt,
      whatsAppHref: null,
    };
  }
  if (input.channel === "email") {
    const report = await prisma.cmaReport.findFirst({
      where: { id: input.reportId, workspaceId: input.actor.workspaceId },
    });
    if (report) await publishDeliveredRevision(report);
    const sent = await sendCmaEmailToLead({
      cmaId: input.reportId,
      workspaceId: input.actor.workspaceId,
      actorUserId: input.actor.user.id,
      role: input.actor.workspaceRole,
      invitationOnly: true,
      skipActivity: true,
    });
    if (!sent.ok) return { ok: false, status: sent.status, message: sent.message };
    await recordCmaTimeline({
      leadId: issued.leadId,
      actorUserId: input.actor.user.id,
      type: "cma_invitation_sent",
      body: "CMA invitation sent by email.",
    });
    return {
      ok: true,
      message: "Invitation sent. The email contains the secure link and no sold data.",
      url: issued.url,
      expiresAt: issued.expiresAt,
      whatsAppHref: null,
    };
  }
  const delivered = await deliverCmaInvitation({
    channel: input.channel,
    issued,
    actor: input.actor,
  });
  if (!delivered.ok) return delivered;
  return {
    ok: true,
    message: delivered.message,
    url: issued.url,
    expiresAt: issued.expiresAt,
    whatsAppHref: input.channel === "whatsapp" ? issued.whatsAppHref : null,
  };
}

function channelName(channel: InvitationChannel): string {
  switch (channel) {
    case "email":
      return "email";
    case "sms":
      return "SMS";
    case "whatsapp":
      return "WhatsApp";
    case "chat":
      return "CRM chat";
    case "link":
      return "link";
    default: {
      const _exhaustive: never = channel;
      return _exhaustive;
    }
  }
}
