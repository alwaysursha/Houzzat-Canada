import { NextResponse } from "next/server";
import {
  canAccessLead,
  requireAgentContextFromRequest,
  type AgentOrgContext,
} from "@/lib/agent";
import { prisma } from "@/lib/prisma";

export async function requireAgentPropertiesContext(
  request: Request,
): Promise<
  | { ok: true; ctx: AgentOrgContext }
  | { ok: false; response: NextResponse }
> {
  const ctx = await requireAgentContextFromRequest(request);
  if (!ctx) {
    return {
      ok: false,
      response: NextResponse.json({ error: "Unauthorized" }, { status: 401 }),
    };
  }
  if (!ctx.workspaceId || !ctx.isWorkspaceCrmAllowed) {
    return {
      ok: false,
      response: NextResponse.json({ error: "Forbidden" }, { status: 403 }),
    };
  }
  return { ok: true, ctx };
}

export async function loadAccessibleAgentLead(
  ctx: AgentOrgContext,
  leadId: string,
) {
  if (!ctx.workspaceId) return null;
  const lead = await prisma.lead.findFirst({
    where: { id: leadId, workspaceId: ctx.workspaceId },
    select: {
      id: true,
      organizationId: true,
      workspaceId: true,
      assignedAgentId: true,
      customerId: true,
    },
  });
  if (!lead || !canAccessLead(ctx, lead)) return null;
  return lead;
}
