import { NextResponse } from "next/server";
import { requireAgentContextFromRequest, type AgentOrgContext } from "@/lib/agent";
import { MarketingActionError } from "@/lib/marketing/campaigns";
import { readMarketingWorkspaceControl } from "@/lib/marketing/control";

export async function requireMarketingAgent(
  request: Request,
): Promise<
  | { ctx: AgentOrgContext; workspaceId: string }
  | NextResponse
> {
  const ctx = await requireAgentContextFromRequest(request);
  if (!ctx) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const workspaceId = ctx.workspaceId?.trim() || "";
  if (!workspaceId) {
    return NextResponse.json({ error: "Workspace required" }, { status: 403 });
  }
  const control = await readMarketingWorkspaceControl(workspaceId);
  if (!control.eligible || !control.enabled) {
    return NextResponse.json(
      { error: "Marketing Centre is not available for this workspace" },
      { status: 403 },
    );
  }
  return { ctx, workspaceId };
}

export function marketingErrorResponse(error: unknown): NextResponse {
  if (error instanceof MarketingActionError) {
    return NextResponse.json(
      { error: error.message, code: error.code },
      { status: error.status },
    );
  }
  console.error("[marketing]", error);
  return NextResponse.json({ error: "Marketing request failed" }, { status: 500 });
}

export function isMarketingAgentReady(
  value: Awaited<ReturnType<typeof requireMarketingAgent>>,
): value is { ctx: AgentOrgContext; workspaceId: string } {
  return !(value instanceof NextResponse);
}
