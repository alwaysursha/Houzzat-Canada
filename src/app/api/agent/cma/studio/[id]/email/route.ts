/**
 * Email a saved CMA through the existing branded sender.
 * PDF bytes are not attached. The rendering account is a separate failure,
 * and a missing PDF must not block the consented link email.
 */

import { NextResponse } from "next/server";
import { requireAgentContextForRequest } from "@/lib/agent";
import { canAccessCmaInWorkspace, findWorkspaceCma } from "@/lib/cma/access";
import { sendCmaEmailToLead } from "@/lib/cma/send-cma-email";
import { recordCmaEngagement } from "@/lib/cma/studio-engagement";

export const runtime = "nodejs";

type Ctx = { params: Promise<{ id: string }> };

export async function POST(request: Request, ctx: Ctx) {
  const { id } = await ctx.params;
  const agent = await requireAgentContextForRequest(request);
  if (!agent?.workspaceId || !agent.workspaceRole) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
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
    return NextResponse.json({ error: "CMA not found" }, { status: 404 });
  }
  const result = await sendCmaEmailToLead({
    cmaId: id,
    workspaceId: agent.workspaceId,
    actorUserId: agent.user.id,
    role: agent.workspaceRole,
  });
  if (!result.ok) {
    return NextResponse.json({ error: result.message }, { status: result.status });
  }
  await recordCmaEngagement({
    action: "CMA_EMAIL_SENT",
    reportId: report.id,
    workspaceId: agent.workspaceId,
    actorId: agent.user.id,
  });
  return NextResponse.json({
    emailed: true,
    stubbed: result.stubbed,
    attachment: "link-only",
  });
}
