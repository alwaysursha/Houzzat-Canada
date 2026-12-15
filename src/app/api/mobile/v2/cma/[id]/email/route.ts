/**
 * Stage 5.12A — POST /api/mobile/v2/cma/[id]/email
 */

import { NextResponse } from "next/server";
import {
  authorizeMobileCmaWorkspace,
  canAccessCmaInWorkspace,
  findWorkspaceCma,
} from "@/lib/cma/access";
import { issueCmaInvitation, recordCmaTimeline } from "@/lib/cma/issue-invitation";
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

    await publishDeliveredRevision(report);
    const issued = await issueCmaInvitation({
      reportId: report.id,
      workspaceId: access.workspaceId,
      actorUserId: access.userId,
    });
    if (!issued.ok) {
      return NextResponse.json(
        { ok: false, code: "VALIDATION_ERROR", message: issued.message },
        { status: issued.status },
      );
    }
    const result = await sendCmaEmailToLead({
      cmaId: id,
      workspaceId: access.workspaceId,
      actorUserId: access.userId,
      role: access.role,
      invitationOnly: true,
      skipActivity: true,
    });

    if (!result.ok) {
      return NextResponse.json(
        { ok: false, code: result.code, message: result.message },
        { status: result.status },
      );
    }
    await recordCmaTimeline({
      leadId: issued.leadId,
      actorUserId: access.userId,
      type: "cma_invitation_sent",
      body: "CMA invitation sent by email.",
    });

    return NextResponse.json({
      ok: true,
      data: {
        emailed: true,
        emailLogId: result.emailLogId ?? null,
        stubbed: result.stubbed,
        attachment: "omitted",
        expiresAt: issued.expiresAt,
        message: "Invitation sent. The email contains the secure link and no sold data.",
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
