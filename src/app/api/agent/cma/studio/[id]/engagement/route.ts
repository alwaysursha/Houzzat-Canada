/**
 * Read CMA engagement, or record that the agent copied the share link.
 * View events are written by the public report page. This route cannot
 * invent a view or an email.
 */

import { NextResponse } from "next/server";
import { z } from "zod";
import { requireAgentContextForRequest } from "@/lib/agent";
import { canAccessCmaInWorkspace, findWorkspaceCma } from "@/lib/cma/access";
import { publishDeliveredRevision } from "@/lib/cma/published-revision";
import { listCmaEngagement, recordCmaEngagement } from "@/lib/cma/studio-engagement";

export const runtime = "nodejs";

type Ctx = { params: Promise<{ id: string }> };

const copySchema = z.object({
  action: z.literal("CMA_LINK_COPIED"),
});

async function owned(request: Request, id: string) {
  const agent = await requireAgentContextForRequest(request);
  if (!agent?.workspaceId || !agent.workspaceRole) {
    return { error: "Unauthorized" as const, status: 401 as const };
  }
  const report = await findWorkspaceCma({ id, workspaceId: agent.workspaceId });
  if (
    !report ||
    !canAccessCmaInWorkspace({
      role: agent.workspaceRole,
      cmaAgentId: report.agentId,
      userId: agent.user.id,
    })
  ) {
    return { error: "CMA not found" as const, status: 404 as const };
  }
  return { agent, report };
}

export async function GET(request: Request, ctx: Ctx) {
  const { id } = await ctx.params;
  const loaded = await owned(request, id);
  if ("error" in loaded) {
    return NextResponse.json({ error: loaded.error }, { status: loaded.status });
  }
  const events = await listCmaEngagement({
    reportId: loaded.report.id,
    workspaceId: loaded.agent.workspaceId!,
  });
  return NextResponse.json({ events: events ?? [] });
}

export async function POST(request: Request, ctx: Ctx) {
  const { id } = await ctx.params;
  const loaded = await owned(request, id);
  if ("error" in loaded) {
    return NextResponse.json({ error: loaded.error }, { status: loaded.status });
  }
  const parsed = copySchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ error: "Unsupported engagement event" }, { status: 400 });
  }
  await recordCmaEngagement({
    action: "CMA_LINK_COPIED",
    reportId: loaded.report.id,
    workspaceId: loaded.agent.workspaceId!,
    actorId: loaded.agent.user.id,
  });
  const updatedAt = await publishDeliveredRevision(loaded.report);
  return NextResponse.json({ recorded: true, updatedAt });
}
