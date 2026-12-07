/**
 * Tenant-scoped email when a CHAT message is newly persisted.
 *
 * Agent → lead: branded "Read Message" mail to that lead's customer.
 * Lead → agent: "View Reply" mail to the assigned agent in the same workspace.
 *
 * The message body is not included. The link requires sign-in.
 * A failed send never throws to the chat writer. One message id is claimed
 * once, so a retry does not send a second email.
 */
import type { MessageChannel, MessageKind, MessageSenderKind } from "@prisma/client";
import { sealCustomerEmailHref } from "@/lib/auth/email-access";
import { chatsPageHref } from "@/lib/agent/chats-inbox-query";
import { CUSTOMER_CHAT_PAGE_HREF } from "@/lib/customer-chat/query";
import { isValidMailbox } from "@/lib/email/custom-sending-policy";
import { ctaButton, emailLayout, escapeHtml } from "@/lib/email/layout";
import {
  resolveLeadCustomerEmailChrome,
  type EmailBrandChrome,
} from "@/lib/email/tenant-email-brand";
import { sendNotification } from "@/lib/notifications";
import { prisma, scheduleWorkerSideEffect } from "@/lib/prisma";
import {
  joinTenantOrigin,
  resolveWorkspaceConsumerOrigin,
} from "@/lib/tenancy/canonical-public-origin";

export const CHAT_MESSAGE_EMAIL_AUTOMATION_KEY = "chat_message_email";

export type ChatMessageEmailDirection = "agent_to_customer" | "customer_to_agent";

export type ChatMessageEmailMessage = {
  id: string;
  channel: MessageChannel | string;
  kind: MessageKind | string;
  senderKind: MessageSenderKind | string;
  senderName: string;
};

export type ChatMessageEmailInput = {
  leadId: string;
  trustedWorkspaceId: string;
  created: boolean;
  message: ChatMessageEmailMessage;
};

export type ChatMessageEmailLead = {
  id: string;
  workspaceId: string;
  assignedAgentId: string | null;
  customer: {
    id: string;
    email: string | null;
    name: string | null;
    disabledAt: Date | null;
  } | null;
};

export type ChatMessageEmailAssignee = {
  id: string;
  email: string | null;
  disabledAt: Date | null;
};

export type ChatMessageEmailSendResult = {
  email: "sent" | "skipped" | "failed";
};

export type ChatMessageEmailDeps = {
  loadLead?: (
    leadId: string,
    workspaceId: string,
  ) => Promise<ChatMessageEmailLead | null>;
  loadAssignee?: (
    workspaceId: string,
    userId: string,
  ) => Promise<ChatMessageEmailAssignee | null>;
  resolveOrigin?: (workspaceId: string) => Promise<string>;
  resolveChrome?: (input: {
    workspaceId: string;
    leadId: string;
    customerId: string | null;
  }) => Promise<{ chrome: EmailBrandChrome; replyTo: string | null } | null>;
  claim?: (input: {
    workspaceId: string;
    leadId: string;
    messageId: string;
    direction: ChatMessageEmailDirection;
  }) => Promise<string | null>;
  finish?: (
    dispatchId: string,
    status: "SENT" | "FAILED" | "SKIPPED",
  ) => Promise<void>;
  sealHref?: (input: {
    workspaceId: string;
    userId: string;
    href: string;
  }) => Promise<string | null>;
  send?: (input: {
    toEmail: string;
    subject: string;
    text: string;
    html: string;
    workspaceId: string;
    replyTo: string | null;
  }) => Promise<ChatMessageEmailSendResult>;
};

const ID_PREFIX_LEN = 8;

function idPrefix(id: string): string {
  return id.slice(0, ID_PREFIX_LEN);
}

export function chatMessageEmailDirection(
  input: ChatMessageEmailInput,
): ChatMessageEmailDirection | null {
  if (!isChatMessageEmailEligible(input)) return null;
  if (input.message.senderKind === "AGENT") return "agent_to_customer";
  if (input.message.senderKind === "CUSTOMER") return "customer_to_agent";
  return null;
}

export function isChatMessageEmailEligible(input: ChatMessageEmailInput): boolean {
  return (
    input.created === true &&
    input.message.channel === "CHAT" &&
    input.message.kind === "TEXT" &&
    (input.message.senderKind === "AGENT" ||
      input.message.senderKind === "CUSTOMER") &&
    Boolean(input.leadId.trim()) &&
    Boolean(input.trustedWorkspaceId.trim()) &&
    Boolean(input.message.id.trim())
  );
}

export function chatMessageEmailCycleKey(
  direction: ChatMessageEmailDirection,
  messageId: string,
): string {
  return `${direction}:${messageId}`;
}

export function customerChatReadUrl(origin: string): string {
  return joinTenantOrigin(origin, CUSTOMER_CHAT_PAGE_HREF);
}

export function agentChatViewUrl(origin: string, leadId: string): string {
  return joinTenantOrigin(origin, chatsPageHref(leadId));
}

function displayName(name: string | null | undefined, fallback: string): string {
  const trimmed = name?.replace(/\s+/g, " ").trim();
  return trimmed || fallback;
}

export function buildCustomerChatNoticeEmail(input: {
  agentName: string;
  readUrl: string;
  chrome?: EmailBrandChrome | null;
}): { subject: string; text: string; html: string } {
  const agent = displayName(input.agentName, "your agent");
  const brand = input.chrome?.brandLabel?.trim() || "your agent";
  const subject = `New message from ${agent}`;
  const text = [
    `${agent} sent you a message.`,
    "",
    "Sign in to read it. The message itself is not included in this email.",
    "",
    `Read Message: ${input.readUrl}`,
  ].join("\n");
  const html = emailLayout({
    title: subject,
    subject,
    subtitle: `A private message from ${brand}.`,
    preheader: "Sign in to read your message.",
    ...input.chrome,
    bodyHtml: `
      <p style="margin:0 0 12px;color:#115e59">You have a new message from ${escapeHtml(agent)}.</p>
      <p style="margin:0 0 4px;color:#115e59">Sign in to read it. This email does not include the message.</p>
      ${ctaButton(input.readUrl, "Read Message")}
    `,
  });
  return { subject, text, html };
}

export function buildAgentChatNoticeEmail(input: {
  leadName: string;
  viewUrl: string;
  chrome?: EmailBrandChrome | null;
}): { subject: string; text: string; html: string } {
  const lead = displayName(input.leadName, "a lead");
  const subject = `New message from ${lead}`;
  const text = [
    subject,
    "",
    "Open the conversation in HouzzatPRO. The message itself is not included in this email.",
    "",
    `View Reply: ${input.viewUrl}`,
  ].join("\n");
  const html = emailLayout({
    title: subject,
    subject,
    subtitle: "A lead replied in chat.",
    preheader: "Open the conversation to read the reply.",
    ...input.chrome,
    bodyHtml: `
      <p style="margin:0 0 12px;color:#115e59">${escapeHtml(lead)} sent a new chat message.</p>
      <p style="margin:0 0 4px;color:#115e59">Sign in to your workspace to read it. This email does not include the message.</p>
      ${ctaButton(input.viewUrl, "View Reply")}
    `,
  });
  return { subject, text, html };
}

function isUniqueConflict(error: unknown): boolean {
  return (
    typeof error === "object" &&
    error !== null &&
    "code" in error &&
    (error as { code?: unknown }).code === "P2002"
  );
}

async function defaultLoadLead(
  leadId: string,
  workspaceId: string,
): Promise<ChatMessageEmailLead | null> {
  const lead = await prisma.lead.findFirst({
    where: { id: leadId, workspaceId },
    select: {
      id: true,
      workspaceId: true,
      assignedAgentId: true,
      customer: {
        select: { id: true, email: true, name: true, disabledAt: true },
      },
    },
  });
  if (!lead?.workspaceId) return null;
  return {
    id: lead.id,
    workspaceId: lead.workspaceId,
    assignedAgentId: lead.assignedAgentId,
    customer: lead.customer,
  };
}

function defaultLoadAssignee(
  workspaceId: string,
  userId: string,
): Promise<ChatMessageEmailAssignee | null> {
  return prisma.workspaceMember
    .findFirst({
      where: { workspaceId, userId, status: "ACTIVE" },
      select: {
        user: {
          select: { id: true, email: true, disabledAt: true },
        },
      },
    })
    .then((row) => row?.user ?? null);
}

async function defaultClaim(input: {
  workspaceId: string;
  leadId: string;
  messageId: string;
  direction: ChatMessageEmailDirection;
}): Promise<string | null> {
  try {
    const row = await prisma.smsAutomationDispatch.create({
      data: {
        workspaceId: input.workspaceId,
        leadId: input.leadId,
        automationKey: CHAT_MESSAGE_EMAIL_AUTOMATION_KEY,
        cycleKey: chatMessageEmailCycleKey(input.direction, input.messageId),
        status: "PROCESSING",
        messageId: input.messageId,
      },
      select: { id: true },
    });
    return row.id;
  } catch (error) {
    if (isUniqueConflict(error)) return null;
    throw error;
  }
}

async function defaultFinish(
  dispatchId: string,
  status: "SENT" | "FAILED" | "SKIPPED",
): Promise<void> {
  await prisma.smsAutomationDispatch.updateMany({
    where: { id: dispatchId, status: "PROCESSING" },
    data: {
      status,
      processedAt: new Date(),
      errorCode: status === "FAILED" ? "DELIVERY_FAILED" : null,
    },
  });
}

async function defaultSend(input: {
  toEmail: string;
  subject: string;
  text: string;
  html: string;
  workspaceId: string;
  replyTo: string | null;
}): Promise<ChatMessageEmailSendResult> {
  const result = await sendNotification({
    toEmail: input.toEmail,
    subject: input.subject,
    text: input.text,
    html: input.html,
    workspaceId: input.workspaceId,
    replyTo: input.replyTo,
    stream: "notify",
  });
  return { email: result.email };
}

function logSkip(
  reason: string,
  input: ChatMessageEmailInput,
  direction: ChatMessageEmailDirection | null,
): void {
  console.info(`[chat-email] skipped: ${reason}`, {
    direction,
    messagePrefix: idPrefix(input.message.id),
    leadPrefix: idPrefix(input.leadId),
    workspacePrefix: idPrefix(input.trustedWorkspaceId),
  });
}

export async function deliverChatMessageEmail(
  input: ChatMessageEmailInput,
  deps: ChatMessageEmailDeps = {},
): Promise<void> {
  const direction = chatMessageEmailDirection(input);
  if (!direction) return;

  const loadLead = deps.loadLead ?? defaultLoadLead;
  const loadAssignee = deps.loadAssignee ?? defaultLoadAssignee;
  const resolveOrigin = deps.resolveOrigin ?? resolveWorkspaceConsumerOrigin;
  const resolveChrome = deps.resolveChrome ?? resolveLeadCustomerEmailChrome;
  const claim = deps.claim ?? defaultClaim;
  const finish = deps.finish ?? defaultFinish;
  const send = deps.send ?? defaultSend;
  const seal = Object.prototype.hasOwnProperty.call(deps, "sealHref")
    ? deps.sealHref
    : sealCustomerEmailHref;

  let dispatchId: string | null = null;
  try {
    const lead = await loadLead(input.leadId, input.trustedWorkspaceId);
    if (!lead || lead.workspaceId !== input.trustedWorkspaceId) {
      logSkip("workspace_mismatch", input, direction);
      return;
    }

    const origin = await resolveOrigin(lead.workspaceId);
    const chrome = await resolveChrome({
      workspaceId: lead.workspaceId,
      leadId: lead.id,
      customerId: lead.customer?.id ?? null,
    });

    let toEmail = "";
    let rendered: { subject: string; text: string; html: string } | null = null;

    if (direction === "agent_to_customer") {
      const customer = lead.customer;
      const email = customer?.email?.trim() ?? "";
      if (!customer || customer.disabledAt || !isValidMailbox(email)) {
        logSkip("no_customer_email", input, direction);
        return;
      }
      toEmail = email;
      const plainReadUrl = customerChatReadUrl(origin);
      const readUrl = seal
        ? ((await seal({
            workspaceId: lead.workspaceId,
            userId: customer.id,
            href: plainReadUrl,
          })) ?? plainReadUrl)
        : plainReadUrl;
      rendered = buildCustomerChatNoticeEmail({
        agentName: input.message.senderName,
        readUrl,
        chrome: chrome?.chrome,
      });
    } else {
      if (!lead.assignedAgentId) {
        logSkip("no_assignee", input, direction);
        return;
      }
      const assignee = await loadAssignee(lead.workspaceId, lead.assignedAgentId);
      const email = assignee?.email?.trim() ?? "";
      if (!assignee || assignee.disabledAt || !isValidMailbox(email)) {
        logSkip("no_agent_email", input, direction);
        return;
      }
      toEmail = email;
      const leadName =
        lead.customer?.name?.trim() || input.message.senderName;
      rendered = buildAgentChatNoticeEmail({
        leadName,
        viewUrl: agentChatViewUrl(origin, lead.id),
        chrome: chrome?.chrome,
      });
    }

    dispatchId = await claim({
      workspaceId: lead.workspaceId,
      leadId: lead.id,
      messageId: input.message.id,
      direction,
    });
    if (!dispatchId) {
      logSkip("duplicate", input, direction);
      return;
    }

    const result = await send({
      toEmail,
      subject: rendered.subject,
      text: rendered.text,
      html: rendered.html,
      workspaceId: lead.workspaceId,
      replyTo: chrome?.replyTo ?? null,
    });
    const status =
      result.email === "sent"
        ? "SENT"
        : result.email === "skipped"
          ? "SKIPPED"
          : "FAILED";
    await finish(dispatchId, status);
    if (status === "FAILED") {
      console.error("[chat-email] delivery failed", {
        direction,
        messagePrefix: idPrefix(input.message.id),
        leadPrefix: idPrefix(lead.id),
        workspacePrefix: idPrefix(lead.workspaceId),
      });
    }
  } catch (error) {
    if (dispatchId) {
      await finish(dispatchId, "FAILED").catch(() => undefined);
    }
    console.error("[chat-email] delivery failed", {
      direction,
      messagePrefix: idPrefix(input.message.id),
      leadPrefix: idPrefix(input.leadId),
      workspacePrefix: idPrefix(input.trustedWorkspaceId),
      error: error instanceof Error ? error.name : "Error",
    });
  }
}

export function scheduleChatMessageEmail(input: ChatMessageEmailInput): void {
  if (!isChatMessageEmailEligible(input)) return;
  scheduleWorkerSideEffect(deliverChatMessageEmail(input));
}
