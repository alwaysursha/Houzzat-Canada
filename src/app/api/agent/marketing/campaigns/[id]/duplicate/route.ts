import { NextResponse } from "next/server";
import {
  isMarketingAgentReady,
  marketingErrorResponse,
  requireMarketingAgent,
} from "@/lib/marketing/agent-route";
import { duplicateWorkspaceCampaign } from "@/lib/marketing/library";

export const runtime = "nodejs";

type RouteContext = { params: Promise<{ id: string }> };

export async function POST(request: Request, context: RouteContext) {
  const auth = await requireMarketingAgent(request);
  if (!isMarketingAgentReady(auth)) return auth;
  try {
    const { id } = await context.params;
    const campaign = await duplicateWorkspaceCampaign({
      workspaceId: auth.workspaceId,
      campaignId: id,
      userId: auth.ctx.user.id,
    });
    return NextResponse.json({ ok: true, campaign });
  } catch (error) {
    return marketingErrorResponse(error);
  }
}
