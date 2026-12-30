import { NextResponse } from "next/server";
import type { LeadStatus } from "@prisma/client";
import { PIPELINE_STATUSES } from "@/lib/agent/pipeline";
import {
  isMarketingAgentReady,
  marketingErrorResponse,
  requireMarketingAgent,
} from "@/lib/marketing/agent-route";
import {
  listPipelineAssignments,
  savePipelineAssignment,
} from "@/lib/marketing/pipeline";
import { listPlatformMarketingLibrary } from "@/lib/marketing/library";
import { listMarketingCampaigns } from "@/lib/marketing/campaigns";
import { MarketingActionError } from "@/lib/marketing/campaigns";

export const runtime = "nodejs";

export async function GET(request: Request) {
  const auth = await requireMarketingAgent(request);
  if (!isMarketingAgentReady(auth)) return auth;
  try {
    const [assignments, library, campaigns] = await Promise.all([
      listPipelineAssignments(auth.workspaceId),
      listPlatformMarketingLibrary(),
      listMarketingCampaigns(auth.workspaceId),
    ]);
    return NextResponse.json({
      ok: true,
      stages: PIPELINE_STATUSES,
      assignments,
      library: library.filter((item) => item.status === "PUBLISHED"),
      campaigns: campaigns.filter((campaign) => campaign.status !== "ARCHIVED"),
    });
  } catch (error) {
    return marketingErrorResponse(error);
  }
}

export async function POST(request: Request) {
  const auth = await requireMarketingAgent(request);
  if (!isMarketingAgentReady(auth)) return auth;
  if (!auth.ctx.canManageWorkspace && !auth.ctx.canSeeTeamLeads) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }
  try {
    const body = (await request.json()) as {
      stage?: unknown;
      intentKey?: unknown;
      mode?: unknown;
      libraryKey?: unknown;
      campaignId?: unknown;
      enabled?: unknown;
    };
    if (
      typeof body.stage !== "string" ||
      !(PIPELINE_STATUSES as string[]).includes(body.stage)
    ) {
      throw new MarketingActionError("Invalid pipeline stage", 400, "INVALID_BODY");
    }
    const mode =
      body.mode === "PLATFORM" || body.mode === "TENANT" || body.mode === "NONE"
        ? body.mode
        : "NONE";
    const assignment = await savePipelineAssignment({
      workspaceId: auth.workspaceId,
      stage: body.stage as LeadStatus,
      intentKey: typeof body.intentKey === "string" ? body.intentKey : "ANY",
      mode,
      libraryKey: typeof body.libraryKey === "string" ? body.libraryKey : null,
      campaignId: typeof body.campaignId === "string" ? body.campaignId : null,
      enabled: body.enabled === true,
    });
    return NextResponse.json({ ok: true, assignment });
  } catch (error) {
    return marketingErrorResponse(error);
  }
}
