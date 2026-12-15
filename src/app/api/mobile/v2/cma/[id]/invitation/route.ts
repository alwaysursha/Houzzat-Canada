/**
 * Mobile invitation. Reuses the agent chat context so SMS and CRM chat stay on the existing senders.
 */

import { NextResponse } from "next/server";
import { z } from "zod";
import { canAccessCmaInWorkspace, findWorkspaceCma } from "@/lib/cma/access";
import { handleCmaInvitation } from "@/lib/cma/issue-invitation";
import { authorizeMobileChatContext } from "@/lib/mobile/v2/chat-context";

export const runtime = "nodejs";

const bodySchema = z.object({
  channel: z.enum(["email", "sms", "whatsapp", "chat", "link"]).default("link"),
  renew: z.literal(true).optional(),
});

type Ctx = { params: Promise<{ id: string }> };

export async function POST(request: Request, ctx: Ctx) {
  const access = await authorizeMobileChatContext(request);
  if (!access.ok) {
    return NextResponse.json(
      { ok: false, code: access.code, message: access.message },
      { status: access.status },
    );
  }
  if (!access.ctx.workspaceRole) {
    return NextResponse.json(
      { ok: false, code: "WORKSPACE_FORBIDDEN", message: "Workspace required." },
      { status: 403 },
    );
  }
  const { id } = await ctx.params;
  const report = await findWorkspaceCma({ id, workspaceId: access.workspaceId });
  if (
    !report ||
    !canAccessCmaInWorkspace({
      role: access.ctx.workspaceRole,
      cmaAgentId: report.agentId,
      userId: access.userId,
    })
  ) {
    return NextResponse.json(
      { ok: false, code: "NOT_FOUND", message: "CMA not found" },
      { status: 404 },
    );
  }
  const parsed = bodySchema.safeParse(await request.json().catch(() => ({})));
  if (!parsed.success) {
    return NextResponse.json(
      { ok: false, code: "VALIDATION_ERROR", message: "Choose an invitation channel." },
      { status: 400 },
    );
  }
  const result = await handleCmaInvitation({
    actor: access.ctx,
    reportId: report.id,
    channel: parsed.data.channel,
    renewOnly: parsed.data.renew === true,
  });
  if (!result.ok) {
    return NextResponse.json(
      { ok: false, code: "VALIDATION_ERROR", message: result.message },
      { status: result.status },
    );
  }
  return NextResponse.json({
    ok: true,
    data: {
      message: result.message,
      url: result.url,
      expiresAt: result.expiresAt,
      whatsAppHref: result.whatsAppHref,
    },
  });
}
