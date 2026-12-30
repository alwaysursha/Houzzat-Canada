import { NextResponse } from "next/server";
import { enrollLeadInCampaign } from "@/lib/marketing/enrollments";
import {
  isMarketingAgentReady,
  marketingErrorResponse,
  requireMarketingAgent,
} from "@/lib/marketing/agent-route";

export const runtime = "nodejs";

type RouteContext = { params: Promise<{ id: string }> };

export async function POST(request: Request, context: RouteContext) {
  const auth = await requireMarketingAgent(request);
  if (!isMarketingAgentReady(auth)) return auth;
  try {
    const { id } = await context.params;
    const body = (await request.json()) as { leadId?: unknown };
    const leadId = typeof body.leadId === "string" ? body.leadId.trim() : "";
    if (!leadId) {
      return NextResponse.json({ error: "leadId is required" }, { status: 400 });
    }
    const enrollment = await enrollLeadInCampaign({
      ctx: auth.ctx,
      workspaceId: auth.workspaceId,
      campaignId: id,
      leadId,
    });
    return NextResponse.json({ ok: true, enrollment });
  } catch (error) {
    return marketingErrorResponse(error);
  }
}
