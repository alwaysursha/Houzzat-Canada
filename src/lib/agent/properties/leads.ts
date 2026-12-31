import type { Prisma } from "@prisma/client";
import { leadScopeWhere, type AgentOrgContext } from "@/lib/agent";
import { prisma } from "@/lib/prisma";

export type AgentPropertyLeadPickerRow = {
  id: string;
  name: string;
  email: string | null;
  phone: string | null;
  emailEligible: boolean;
  emailBlockReason: string | null;
};

function leadDisplayName(lead: {
  prospectName: string | null;
  prospectEmail: string | null;
  prospectPhone: string | null;
  customer: { name: string | null; email: string | null; phone: string | null } | null;
}): string {
  return (
    lead.customer?.name?.trim() ||
    lead.prospectName?.trim() ||
    lead.customer?.email?.trim() ||
    lead.prospectEmail?.trim() ||
    lead.customer?.phone?.trim() ||
    lead.prospectPhone?.trim() ||
    "Lead"
  );
}

function emailEligibility(lead: {
  contactConsentAt: Date | null;
  prospectEmail: string | null;
  customer: {
    email: string | null;
    caslConsentAt: Date | null;
    emailAlertsEnabled: boolean | null;
  } | null;
}): { emailEligible: boolean; emailBlockReason: string | null } {
  const email = lead.customer?.email?.trim() || lead.prospectEmail?.trim() || "";
  if (!email) {
    return { emailEligible: false, emailBlockReason: "No email on file" };
  }
  const consented =
    Boolean(lead.contactConsentAt) || Boolean(lead.customer?.caslConsentAt);
  if (!consented) {
    return { emailEligible: false, emailBlockReason: "Needs CASL consent" };
  }
  if (lead.customer?.emailAlertsEnabled === false) {
    return { emailEligible: false, emailBlockReason: "Email alerts are off" };
  }
  return { emailEligible: true, emailBlockReason: null };
}

export async function listAgentPropertyLeads(
  ctx: AgentOrgContext,
  query: string,
): Promise<AgentPropertyLeadPickerRow[]> {
  const view = ctx.canSeeTeamLeads ? "team" : "mine";
  const q = query.trim();
  const searchWhere: Prisma.LeadWhereInput | undefined = q
    ? {
        OR: [
          { prospectName: { contains: q, mode: "insensitive" } },
          { prospectEmail: { contains: q, mode: "insensitive" } },
          { prospectPhone: { contains: q, mode: "insensitive" } },
          { customer: { name: { contains: q, mode: "insensitive" } } },
          { customer: { email: { contains: q, mode: "insensitive" } } },
          { customer: { phone: { contains: q, mode: "insensitive" } } },
        ],
      }
    : undefined;

  const leads = await prisma.lead.findMany({
    where: {
      ...leadScopeWhere(ctx, view),
      ...(ctx.workspaceId ? { workspaceId: ctx.workspaceId } : {}),
      ...(searchWhere ?? {}),
    },
    orderBy: [{ updatedAt: "desc" }, { createdAt: "desc" }],
    take: 25,
    select: {
      id: true,
      prospectName: true,
      prospectEmail: true,
      prospectPhone: true,
      contactConsentAt: true,
      customer: {
        select: {
          name: true,
          email: true,
          phone: true,
          caslConsentAt: true,
          emailAlertsEnabled: true,
        },
      },
    },
  });

  return leads.map((lead) => {
    const eligibility = emailEligibility(lead);
    return {
      id: lead.id,
      name: leadDisplayName(lead),
      email: lead.customer?.email?.trim() || lead.prospectEmail?.trim() || null,
      phone: lead.customer?.phone?.trim() || lead.prospectPhone?.trim() || null,
      ...eligibility,
    };
  });
}
