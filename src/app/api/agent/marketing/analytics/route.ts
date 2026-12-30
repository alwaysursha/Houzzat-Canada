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
    const workspaceId = auth.workspaceId;
    const [campaigns, enrollments, deliveries, skipped] = await Promise.all([
      prisma.marketingCampaign.groupBy({
        by: ["status"],
        where: { workspaceId },
        _count: { _all: true },
      }),
      prisma.marketingEnrollment.groupBy({
        by: ["status"],
        where: { workspaceId },
        _count: { _all: true },
      }),
      prisma.marketingDelivery.groupBy({
        by: ["channel", "status"],
        where: { workspaceId },
        _count: { _all: true },
      }),
      prisma.marketingDelivery.findMany({
        where: { workspaceId, status: "SKIPPED" },
        select: { skipReason: true },
        take: 200,
      }),
    ]);
    const exclusionReasons: Record<string, number> = {};
    for (const row of skipped) {
      const reason = row.skipReason || "skipped";
      exclusionReasons[reason] = (exclusionReasons[reason] ?? 0) + 1;
    }
    return NextResponse.json({
      ok: true,
      campaigns,
      enrollments,
      deliveries,
      exclusionReasons,
    });
  } catch (error) {
    return marketingErrorResponse(error);
  }
}
