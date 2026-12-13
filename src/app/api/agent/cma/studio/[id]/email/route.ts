/**
 * Email a saved CMA through the existing branded sender.
 * The link is always the delivery. A PDF is attached only when requested
 * and the renderer returns a real PDF. A renderer failure still sends the link.
 */

import { NextResponse } from "next/server";
import { requireAgentContextForRequest } from "@/lib/agent";
import { canAccessCmaInWorkspace, findWorkspaceCma } from "@/lib/cma/access";
import { generateCmaPdfForReport } from "@/lib/cma/pdf";
import { planCmaPdfAttachment } from "@/lib/cma/pdf-attachment";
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
  const body = (await request.json().catch(() => null)) as { attachPdf?: unknown } | null;
  const plan = await planCmaPdfAttachment({
    attachPdf: body?.attachPdf === true,
    render: async () => {
      const pdf = await generateCmaPdfForReport({
        reportId: report.id,
        workspaceId: agent.workspaceId!,
      });
      if (!pdf.ok) return { ok: false as const, code: pdf.code };
      return { ok: true as const, filename: pdf.filename, bytes: pdf.bytes };
    },
  });
  const result = await sendCmaEmailToLead({
    cmaId: id,
    workspaceId: agent.workspaceId,
    actorUserId: agent.user.id,
    role: agent.workspaceRole,
    pdfAttachment:
      plan.attachment === "pdf"
        ? { filename: plan.filename, bytes: plan.bytes }
        : null,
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
  if (plan.attachment === "link-only") {
    return NextResponse.json({
      emailed: true,
      stubbed: result.stubbed,
      attachment: "link-only",
    });
  }
  return NextResponse.json({
    emailed: true,
    stubbed: result.stubbed,
    attachment: plan.attachment,
    pdfCode: plan.attachment === "unavailable" ? plan.code : null,
  });
}
