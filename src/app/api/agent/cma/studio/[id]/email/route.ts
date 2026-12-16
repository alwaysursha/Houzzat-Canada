/**
 * Email a secure CMA invitation. The message contains the link only.
 * Sold prices and the PDF stay off the email.
 */

import { NextResponse } from "next/server";
import { requireAgentContextForRequest } from "@/lib/agent";
import { canAccessCmaInWorkspace, findWorkspaceCma } from "@/lib/cma/access";
import { issueCmaInvitation, recordCmaTimeline } from "@/lib/cma/issue-invitation";
import { publishDeliveredRevision } from "@/lib/cma/published-revision";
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
  await publishDeliveredRevision(report);
  const issued = await issueCmaInvitation({
    reportId: report.id,
    workspaceId: agent.workspaceId,
    actorUserId: agent.user.id,
  });
  if (!issued.ok) {
    return NextResponse.json({ error: issued.message }, { status: issued.status });
  }
  const result = await sendCmaEmailToLead({
    cmaId: id,
    workspaceId: agent.workspaceId,
    actorUserId: agent.user.id,
    role: agent.workspaceRole,
    invitationOnly: true,
    skipActivity: true,
  });
  if (!result.ok) {
    return NextResponse.json({ error: result.message }, { status: result.status });
  }
  await recordCmaTimeline({
    leadId: issued.leadId,
    actorUserId: agent.user.id,
    type: "cma_invitation_sent",
    body: "CMA invitation sent by email.",
  });
  await recordCmaEngagement({
    action: "CMA_EMAIL_SENT",
    reportId: report.id,
    workspaceId: agent.workspaceId,
    actorId: agent.user.id,
  });
  return NextResponse.json({
    emailed: true,
    stubbed: result.stubbed,
    attachment: "omitted",
    expiresAt: issued.expiresAt,
    message: "Invitation sent. The email contains the secure link and no sold data.",
  });
}
