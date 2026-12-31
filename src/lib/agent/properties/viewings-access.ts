import { NextResponse } from "next/server";
import {
  loadAccessibleAgentLead,
  requireAgentPropertiesContext,
} from "@/lib/agent/properties/access";
import type { AgentOrgContext } from "@/lib/agent";

export async function requireAgentViewingsAccess(
  request: Request,
  leadId: string,
): Promise<
  | {
      ok: true;
      ctx: AgentOrgContext;
      lead: NonNullable<Awaited<ReturnType<typeof loadAccessibleAgentLead>>>;
    }
  | { ok: false; response: NextResponse }
> {
  const access = await requireAgentPropertiesContext(request);
  if (!access.ok) return access;
  const lead = await loadAccessibleAgentLead(access.ctx, leadId);
  if (!lead) {
    return {
      ok: false,
      response: NextResponse.json({ error: "Lead not found" }, { status: 404 }),
    };
  }
  return { ok: true, ctx: access.ctx, lead };
}
