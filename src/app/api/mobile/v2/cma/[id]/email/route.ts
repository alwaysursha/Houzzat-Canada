/**
 * Stage 5.12A — POST /api/mobile/v2/cma/[id]/email
 */

import { NextResponse } from "next/server";
import {
  authorizeMobileCmaWorkspace,
  canAccessCmaInWorkspace,
  findWorkspaceCma,
} from "@/lib/cma/access";
import { generateCmaPdfForReport } from "@/lib/cma/pdf";
import { emailDeliveryDecision, planCmaPdfAttachment } from "@/lib/cma/pdf-attachment";
import { publishDeliveredRevision } from "@/lib/cma/published-revision";
import { sendCmaEmailToLead } from "@/lib/cma/send-cma-email";

export const runtime = "nodejs";

type Ctx = { params: Promise<{ id: string }> };

export async function POST(request: Request, ctx: Ctx) {
  try {
    const { id } = await ctx.params;
    const access = await authorizeMobileCmaWorkspace(request);
    if (!access.ok) {
      return NextResponse.json(
        { ok: false, code: access.code, message: access.message },
        { status: access.status },
      );
    }

    const report = await findWorkspaceCma({
      id,
      workspaceId: access.workspaceId,
    });
    if (
      !report ||
      !canAccessCmaInWorkspace({
        role: access.role,
        cmaAgentId: report.agentId,
        userId: access.userId,
      })
    ) {
      return NextResponse.json(
        { ok: false, code: "NOT_FOUND", message: "CMA not found" },
        { status: 404 },
      );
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
          workspaceId: access.workspaceId,
        });
        if (!pdf.ok) return { ok: false as const, code: pdf.code };
        return { ok: true as const, filename: pdf.filename, bytes: pdf.bytes };
      },
    });
    const decision = emailDeliveryDecision(plan, body?.pdfFallback);
    if (!decision.send) {
      return NextResponse.json(
        {
          ok: false,
          code: "PDF_UNAVAILABLE",
          message: decision.error,
          attachment: "unavailable",
          pdfCode: decision.code,
        },
        { status: 422 },
      );
    }
    await publishDeliveredRevision(report);
    const result = await sendCmaEmailToLead({
      cmaId: id,
      workspaceId: access.workspaceId,
      actorUserId: access.userId,
      role: access.role,
      pdfAttachment:
        plan.attachment === "pdf"
          ? { filename: plan.filename, bytes: plan.bytes }
          : null,
    });

    if (!result.ok) {
      return NextResponse.json(
        { ok: false, code: result.code, message: result.message },
        { status: result.status },
      );
    }

    return NextResponse.json({
      ok: true,
      data: {
        emailed: true,
        emailLogId: result.emailLogId ?? null,
        stubbed: result.stubbed,
        attachment: plan.attachment === "pdf" ? "pdf" : plan.attachment,
        pdfCode: plan.attachment === "unavailable" ? plan.code : null,
        message:
          plan.attachment === "unavailable"
            ? "The PDF attachment could not be generated. The link was sent because link-only fallback was selected."
            : null,
      },
    });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : "Internal server error";
    return NextResponse.json(
      { ok: false, code: "SERVER_ERROR", message },
      { status: 500 },
    );
  }
}
