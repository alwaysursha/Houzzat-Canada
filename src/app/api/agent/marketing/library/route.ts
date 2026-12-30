import { NextResponse } from "next/server";
import {
  isMarketingAgentReady,
  marketingErrorResponse,
  requireMarketingAgent,
} from "@/lib/marketing/agent-route";
import { listPlatformMarketingLibrary } from "@/lib/marketing/library";
import { listMarketingCampaigns } from "@/lib/marketing/campaigns";

export const runtime = "nodejs";

export async function GET(request: Request) {
  const auth = await requireMarketingAgent(request);
  if (!isMarketingAgentReady(auth)) return auth;
  try {
    const [library, campaigns] = await Promise.all([
      listPlatformMarketingLibrary(),
      listMarketingCampaigns(auth.workspaceId),
    ]);
    return NextResponse.json({
      ok: true,
      library: library.filter((item) => item.status !== "RETIRED"),
      copies: campaigns.filter((campaign) => campaign.origin === "TENANT_COPY"),
    });
  } catch (error) {
    return marketingErrorResponse(error);
  }
}
