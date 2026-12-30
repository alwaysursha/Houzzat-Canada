import { NextResponse } from "next/server";
import {
  createMarketingCampaign,
  listMarketingCampaigns,
  parseCampaignChannel,
} from "@/lib/marketing/campaigns";
import {
  isMarketingAgentReady,
  marketingErrorResponse,
  requireMarketingAgent,
} from "@/lib/marketing/agent-route";
import { readMarketingWorkspaceControl } from "@/lib/marketing/control";

export const runtime = "nodejs";

export async function GET(request: Request) {
  const auth = await requireMarketingAgent(request);
  if (!isMarketingAgentReady(auth)) return auth;
  try {
    const [campaigns, control] = await Promise.all([
      listMarketingCampaigns(auth.workspaceId),
      readMarketingWorkspaceControl(auth.workspaceId),
    ]);
    return NextResponse.json({ ok: true, campaigns, control });
  } catch (error) {
    return marketingErrorResponse(error);
  }
}

export async function POST(request: Request) {
  const auth = await requireMarketingAgent(request);
  if (!isMarketingAgentReady(auth)) return auth;
  try {
    const body = (await request.json()) as {
      name?: unknown;
      channel?: unknown;
      steps?: unknown;
    };
    const campaign = await createMarketingCampaign({
      workspaceId: auth.workspaceId,
      userId: auth.ctx.user.id,
      name: typeof body.name === "string" ? body.name : "",
      channel: parseCampaignChannel(body.channel),
      steps: body.steps,
    });
    return NextResponse.json({ ok: true, campaign });
  } catch (error) {
    return marketingErrorResponse(error);
  }
}
