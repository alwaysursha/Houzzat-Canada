import { NextResponse } from "next/server";
import {
  getMarketingCampaign,
  setMarketingCampaignStatus,
  updateMarketingCampaign,
} from "@/lib/marketing/campaigns";
import {
  isMarketingAgentReady,
  marketingErrorResponse,
  requireMarketingAgent,
} from "@/lib/marketing/agent-route";

export const runtime = "nodejs";

type RouteContext = { params: Promise<{ id: string }> };

export async function GET(request: Request, context: RouteContext) {
  const auth = await requireMarketingAgent(request);
  if (!isMarketingAgentReady(auth)) return auth;
  try {
    const { id } = await context.params;
    const campaign = await getMarketingCampaign(auth.workspaceId, id);
    return NextResponse.json({ ok: true, campaign });
  } catch (error) {
    return marketingErrorResponse(error);
  }
}

export async function PATCH(request: Request, context: RouteContext) {
  const auth = await requireMarketingAgent(request);
  if (!isMarketingAgentReady(auth)) return auth;
  try {
    const { id } = await context.params;
    const body = (await request.json()) as {
      name?: unknown;
      steps?: unknown;
      status?: unknown;
    };
    if (body.status === "ACTIVE" || body.status === "PAUSED" || body.status === "ARCHIVED") {
      const campaign = await setMarketingCampaignStatus({
        workspaceId: auth.workspaceId,
        campaignId: id,
        status: body.status,
      });
      return NextResponse.json({ ok: true, campaign });
    }
    const campaign = await updateMarketingCampaign({
      workspaceId: auth.workspaceId,
      campaignId: id,
      name: typeof body.name === "string" ? body.name : undefined,
      steps: body.steps,
    });
    return NextResponse.json({ ok: true, campaign });
  } catch (error) {
    return marketingErrorResponse(error);
  }
}
