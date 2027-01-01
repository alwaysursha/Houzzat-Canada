/**
 * V2 rail counts + hotness loader. Auth is hostname → workspace → ACTIVE
 * member → canAccessLead. Does not load Shell identity, timeline, email
 * rows, alert rows, listing notes, tours, saved-search query JSON,
 * Looking For, Next Reminder, or listing rows. Reuses computeHotness
 * from the shared hotness engine. Alerts/Emails are count-only.
 */
import type { AgentOrgContext } from "@/lib/agent";
import {
  computeHotness,
  serializeHotness,
  type HotnessSnapshot,
} from "@/lib/agent/hotness";
import { canUseCustomerScopedSignals } from "@/lib/agent/lead-intelligence";
import { CUSTOMER_INQUIRY_SOURCES } from "@/lib/agent/inquiry-sources";
import { v2CanAccessLead } from "@/lib/agent/lead-profile-v2/access";
import { V2_RAIL_VIEW_GROUP_TAKE } from "@/lib/agent/lead-profile-v2/rail-query";
import type { LeadProfileV2RailPanel } from "@/lib/agent/lead-profile-v2/types";
import { prisma } from "@/lib/prisma";

export const V2_RAIL_ACCESS_SELECT = {
  id: true,
  organizationId: true,
  workspaceId: true,
  assignedAgentId: true,
  customerId: true,
  status: true,
  score: true,
  createdAt: true,
  firstRespondedAt: true,
  source: true,
  inquiryTag: true,
  intent: true,
  isBuyer: true,
  isSeller: true,
} as const;

if (V2_RAIL_VIEW_GROUP_TAKE !== 40) {
  throw new Error(
    "Rail view group take drifted from the current first-paint take 40",
  );
}

function serializeHot(hot: HotnessSnapshot): LeadProfileV2RailPanel["hot"] {
  return serializeHotness(hot);
}

export async function loadLeadProfileV2Rail(
  ctx: AgentOrgContext,
  leadId: string,
): Promise<LeadProfileV2RailPanel | null> {
  const lead = await prisma.lead.findUnique({
    where: { id: leadId },
    select: V2_RAIL_ACCESS_SELECT,
  });
  if (!lead || !v2CanAccessLead(ctx, lead)) return null;

  const customerId = lead.customerId;
  const customer = customerId
    ? await prisma.user.findUnique({
        where: { id: customerId },
        select: { workspaceId: true },
      })
    : null;
  const allowCustomerSignals = Boolean(
    customerId &&
      canUseCustomerScopedSignals({
        leadWorkspaceId: lead.workspaceId,
        customerWorkspaceId: customer?.workspaceId,
      }),
  );

  const [saveCount, searchCount, emailCount, alertCount, inquiryCount, hot] =
    await Promise.all([
      allowCustomerSignals && customerId
        ? prisma.savedListing.count({ where: { userId: customerId } })
        : Promise.resolve(0),
      allowCustomerSignals && customerId
        ? prisma.savedSearch.count({ where: { userId: customerId } })
        : Promise.resolve(0),
      prisma.leadEmailLog.count({ where: { leadId: lead.id } }),
      allowCustomerSignals && customerId
        ? prisma.customerAlert.count({ where: { userId: customerId } })
        : Promise.resolve(0),
      customerId && lead.workspaceId
        ? prisma.lead.count({
            where: {
              customerId,
              workspaceId: lead.workspaceId,
              source: { in: [...CUSTOMER_INQUIRY_SOURCES] },
            },
          })
        : Promise.resolve(0),
      computeHotness({
        leadId: lead.id,
        customerId,
        status: lead.status,
        score: lead.score,
        createdAt: lead.createdAt,
        firstRespondedAt: lead.firstRespondedAt,
        workspaceId: lead.workspaceId,
        source: lead.source,
        inquiryTag: lead.inquiryTag,
        intent: lead.intent,
        isBuyer: lead.isBuyer,
        isSeller: lead.isSeller,
      }),
    ]);

  return {
    stats: {
      saves: saveCount,
      savedSearches: searchCount,
      inquiries: inquiryCount,
      alerts: alertCount,
      emails: emailCount,
    },
    hot: serializeHot(hot),
  };
}
