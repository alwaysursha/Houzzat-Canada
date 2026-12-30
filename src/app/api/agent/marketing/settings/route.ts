import { NextResponse } from "next/server";
import {
  isMarketingAgentReady,
  marketingErrorResponse,
  requireMarketingAgent,
} from "@/lib/marketing/agent-route";
import {
  readMarketingWorkspaceControl,
  saveMarketingWorkspaceSettings,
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
    const body = (await request.json()) as {
      quietHoursStart?: unknown;
      quietHoursEnd?: unknown;
      timeZone?: unknown;
      maxPerLeadPerDay?: unknown;
    };
    await saveMarketingWorkspaceSettings({
      workspaceId: auth.workspaceId,
      quietHoursStart:
        typeof body.quietHoursStart === "number" ? body.quietHoursStart : null,
      quietHoursEnd:
        typeof body.quietHoursEnd === "number" ? body.quietHoursEnd : null,
      timeZone: typeof body.timeZone === "string" ? body.timeZone : undefined,
      maxPerLeadPerDay:
        typeof body.maxPerLeadPerDay === "number"
          ? body.maxPerLeadPerDay
          : undefined,
    });
    const control = await readMarketingWorkspaceControl(auth.workspaceId);
    return NextResponse.json({ ok: true, control });
  } catch (error) {
    return marketingErrorResponse(error);
  }
}
