/**
 * Agent action to bind the lead's consumer and deliver a sold-data-free invitation.
 */

import { NextResponse } from "next/server";
import { z } from "zod";
import { requireAgentContextForRequest } from "@/lib/agent";
import { canAccessCmaInWorkspace, findWorkspaceCma } from "@/lib/cma/access";
import { handleCmaInvitation } from "@/lib/cma/issue-invitation";

export const runtime = "nodejs";

const bodySchema = z.object({
  channel: z.enum(["email", "sms", "whatsapp", "chat", "link"]).default("link"),
  renew: z.literal(true).optional(),
});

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
  const parsed = bodySchema.safeParse(await request.json().catch(() => ({})));
  if (!parsed.success) {
    return NextResponse.json({ error: "Choose an invitation channel." }, { status: 400 });
  }
  const result = await handleCmaInvitation({
    actor: agent,
    reportId: report.id,
    channel: parsed.data.channel,
    renewOnly: parsed.data.renew === true,
  });
  if (!result.ok) {
    return NextResponse.json({ error: result.message }, { status: result.status });
  }
  return NextResponse.json({
    sent: true,
    message: result.message,
    url: result.url,
    expiresAt: result.expiresAt,
    whatsAppHref: result.whatsAppHref,
  });
}
