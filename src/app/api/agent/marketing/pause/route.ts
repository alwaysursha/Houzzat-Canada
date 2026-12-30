import { NextResponse } from "next/server";
import {
  isMarketingAgentReady,
  marketingErrorResponse,
  requireMarketingAgent,
} from "@/lib/marketing/agent-route";
import {
  readMarketingWorkspaceControl,
  setMarketingWorkspaceControl,
} from "@/lib/marketing/control";

export const runtime = "nodejs";

export async function GET(request: Request) {
  const auth = await requireMarketingAgent(request);
  if (!isMarketingAgentReady(auth)) return auth;
  try {
    const control = await readMarketingWorkspaceControl(auth.workspaceId);
    return NextResponse.json({ ok: true, control });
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
    const body = (await request.json()) as { paused?: unknown };
    if (typeof body.paused !== "boolean") {
      return NextResponse.json({ error: "paused is required" }, { status: 400 });
    }
    const control = await setMarketingWorkspaceControl({
      workspaceId: auth.workspaceId,
      paused: body.paused,
      operatorId: auth.ctx.user.id,
    });
    return NextResponse.json({ ok: true, control });
  } catch (error) {
    return marketingErrorResponse(error);
  }
}
