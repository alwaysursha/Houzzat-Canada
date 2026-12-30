import { NextResponse } from "next/server";
import { canAccessLead } from "@/lib/agent";
import { prisma } from "@/lib/prisma";
import {
  isMarketingAgentReady,
  marketingErrorResponse,
  requireMarketingAgent,
} from "@/lib/marketing/agent-route";
import { exitMarketingEnrollment } from "@/lib/marketing/enrollments";
import { MarketingActionError } from "@/lib/marketing/campaigns";

export const runtime = "nodejs";

type RouteContext = { params: Promise<{ id: string }> };

export async function POST(request: Request, context: RouteContext) {
  const auth = await requireMarketingAgent(request);
  if (!isMarketingAgentReady(auth)) return auth;
  try {
    const { id } = await context.params;
    const enrollment = await prisma.marketingEnrollment.findFirst({
      where: { id, workspaceId: auth.workspaceId },
      include: {
        lead: {
          select: {
            organizationId: true,
            workspaceId: true,
            assignedAgentId: true,
          },
        },
      },
    });
    if (!enrollment || !canAccessLead(auth.ctx, enrollment.lead)) {
      throw new MarketingActionError("Enrollment not found", 404, "NOT_FOUND");
    }
    const updated = await exitMarketingEnrollment({
      workspaceId: auth.workspaceId,
      enrollmentId: id,
      reason: "manual",
      userId: auth.ctx.user.id,
    });
    return NextResponse.json({ ok: true, enrollment: updated });
  } catch (error) {
    return marketingErrorResponse(error);
  }
}
