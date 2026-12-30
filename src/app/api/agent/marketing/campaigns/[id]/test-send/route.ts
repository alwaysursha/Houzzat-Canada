import { NextResponse } from "next/server";
import {
  isMarketingAgentReady,
  marketingErrorResponse,
  requireMarketingAgent,
} from "@/lib/marketing/agent-route";
import { sendMarketingTestStep } from "@/lib/marketing/test-send";

export const runtime = "nodejs";

type RouteContext = { params: Promise<{ id: string }> };

export async function POST(request: Request, context: RouteContext) {
  const auth = await requireMarketingAgent(request);
  if (!isMarketingAgentReady(auth)) return auth;
  try {
    const { id } = await context.params;
    const body = (await request.json()) as { stepPosition?: unknown };
    const stepPosition = Number(body.stepPosition ?? 0);
    const result = await sendMarketingTestStep({
      workspaceId: auth.workspaceId,
      campaignId: id,
      stepPosition,
    });
    return NextResponse.json({ ok: true, ...result });
  } catch (error) {
    return marketingErrorResponse(error);
  }
}
