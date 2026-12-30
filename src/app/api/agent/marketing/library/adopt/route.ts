import { NextResponse } from "next/server";
import {
  isMarketingAgentReady,
  marketingErrorResponse,
  requireMarketingAgent,
} from "@/lib/marketing/agent-route";
import { adoptPlatformCampaign } from "@/lib/marketing/library";

export const runtime = "nodejs";

export async function POST(request: Request) {
  const auth = await requireMarketingAgent(request);
  if (!isMarketingAgentReady(auth)) return auth;
  try {
    const body = (await request.json()) as {
      libraryKey?: unknown;
      customize?: unknown;
    };
    const campaign = await adoptPlatformCampaign({
      workspaceId: auth.workspaceId,
      libraryKey: typeof body.libraryKey === "string" ? body.libraryKey : "",
      userId: auth.ctx.user.id,
      customize: body.customize === true,
    });
    return NextResponse.json({ ok: true, campaign });
  } catch (error) {
    return marketingErrorResponse(error);
  }
}
