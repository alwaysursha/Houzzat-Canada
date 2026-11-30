/**
 * Lead + conversation lookup for mobile chat routes.
 * Authority stays on the mobile AgentOrgContext. Callers do not pass a workspace id.
 */

import type { AgentOrgContext } from "@/lib/agent";
import {
  loadAccessibleAgentConversationLead,
  type AccessibleAgentConversationLead,
} from "@/lib/conversations/agent-conversation-read";
import {
  findLeadConversation,
  type LeadConversationRecord,
} from "@/lib/conversations/lead-conversation";
import { prisma } from "@/lib/prisma";

export async function loadMobileChatLead(
  ctx: AgentOrgContext,
  leadId: string,
): Promise<
  | {
      ok: true;
      lead: AccessibleAgentConversationLead & { workspaceId: string };
      conversation: LeadConversationRecord | null;
    }
  | { ok: false; status: 404 }
> {
  const lead = await loadAccessibleAgentConversationLead(prisma, ctx, leadId);
  if (!lead?.workspaceId) return { ok: false, status: 404 };
  const conversation = await findLeadConversation(prisma, {
    workspaceId: lead.workspaceId,
    leadId: lead.id,
  });
  return {
    ok: true,
    lead: { ...lead, workspaceId: lead.workspaceId },
    conversation,
  };
}
