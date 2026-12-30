import { NextResponse } from "next/server";
import { canAccessLead, requireAgentContextFromRequest } from "@/lib/agent";
import { prisma } from "@/lib/prisma";
import { listLeadMarketing } from "@/lib/marketing/enrollments";
import { marketingErrorResponse } from "@/lib/marketing/agent-route";

export const runtime = "nodejs";

type RouteContext = { params: Promise<{ id: string }> };

export async function GET(request: Request, context: RouteContext) {
  const ctx = await requireAgentContextFromRequest(request);
  if (!ctx) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const workspaceId = ctx.workspaceId?.trim() || "";
  if (!workspaceId) {
    return NextResponse.json({ error: "Workspace required" }, { status: 403 });
  }
  try {
    const { id } = await context.params;
    const lead = await prisma.lead.findFirst({
      where: { id, workspaceId },
      select: {
        id: true,
        organizationId: true,
        workspaceId: true,
        assignedAgentId: true,
      },
    });
    if (!lead || !canAccessLead(ctx, lead)) {
      return NextResponse.json({ error: "Lead not found" }, { status: 404 });
    }
    const data = await listLeadMarketing(workspaceId, lead.id);
    return NextResponse.json({ ok: true, ...data });
  } catch (error) {
    return marketingErrorResponse(error);
  }
}
