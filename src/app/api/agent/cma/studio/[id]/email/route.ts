/**
 * Email a saved CMA through the existing branded sender.
 * Link-only delivery never asks the renderer for a PDF.
 * A requested PDF is attached only when the renderer returns a real PDF.
 * If that fails, the email is not sent unless the agent chose link fallback.
 */

import { NextResponse } from "next/server";
import { requireAgentContextForRequest } from "@/lib/agent";
import { canAccessCmaInWorkspace, findWorkspaceCma } from "@/lib/cma/access";
import { generateCmaPdfForReport } from "@/lib/cma/pdf";
import { emailDeliveryDecision, planCmaPdfAttachment } from "@/lib/cma/pdf-attachment";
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
  const body = (await request.json().catch(() => null)) as {
    attachPdf?: unknown;
    pdfFallback?: unknown;
  } | null;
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
  const decision = emailDeliveryDecision(plan, body?.pdfFallback);
  if (!decision.send) {
    return NextResponse.json(
      {
        emailed: false,
        attachment: "unavailable",
        error: decision.error,
        pdfCode: decision.code,
      },
      { status: 422 },
    );
  }
  await publishDeliveredRevision(report);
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
  if (plan.attachment === "pdf") {
    return NextResponse.json({
      emailed: true,
      stubbed: result.stubbed,
      attachment: "pdf",
    });
  }
  return NextResponse.json({
    emailed: true,
    stubbed: result.stubbed,
    attachment: "unavailable",
    pdfCode: plan.code,
    fallback: "link",
    error: "The PDF attachment could not be generated. The link was sent because link-only fallback was selected.",
  });
}
