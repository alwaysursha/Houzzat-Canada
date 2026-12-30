import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import {
  isMarketingAgentReady,
  marketingErrorResponse,
  requireMarketingAgent,
} from "@/lib/marketing/agent-route";

export const runtime = "nodejs";

export async function GET(request: Request) {
  const auth = await requireMarketingAgent(request);
  if (!isMarketingAgentReady(auth)) return auth;
  try {
    const url = new URL(request.url);
    const leadId = url.searchParams.get("leadId")?.trim() || undefined;
    const history = await prisma.marketingHistoryEvent.findMany({
      where: {
        workspaceId: auth.workspaceId,
        ...(leadId ? { leadId } : {}),
      },
      orderBy: { createdAt: "desc" },
      take: 100,
    });
    return NextResponse.json({ ok: true, history });
  } catch (error) {
    return marketingErrorResponse(error);
  }
}
