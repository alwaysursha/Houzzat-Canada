import { NextResponse } from "next/server";
import { z } from "zod";
import { requireAgentViewingsAccess } from "@/lib/agent/properties/viewings-access";
import {
  deliverViewingPlanShare,
  logViewingShareActivity,
} from "@/lib/mobile/v2/viewings-planner";

export const runtime = "nodejs";

const schema = z.object({
  channel: z.enum([
    "email",
    "whatsapp",
    "sms",
    "copy_link",
    "native_share",
    "crm_email",
    "crm_chat",
  ]),
  targetLeadId: z.string().trim().min(1).optional(),
});

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  try {
    const { id } = await context.params;
    const access = await requireAgentViewingsAccess(request, id);
    if (!access.ok) return access.response;

    let json: unknown;
    try {
      json = await request.json();
    } catch {
      return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
    }

    const parsed = schema.safeParse(json);
    if (!parsed.success) {
      return NextResponse.json({ error: "Invalid channel" }, { status: 400 });
    }

    if (
      parsed.data.channel === "crm_email" ||
      parsed.data.channel === "crm_chat"
    ) {
      const delivered = await deliverViewingPlanShare({
        plannerLeadId: access.lead.id,
        targetLeadId: parsed.data.targetLeadId ?? access.lead.id,
        workspaceId: access.ctx.workspaceId!,
        agentId: access.ctx.user.id,
        channel: parsed.data.channel,
        ctx: access.ctx,
      });
      if (!delivered.ok) {
        return NextResponse.json(
          { error: delivered.message },
          { status: delivered.status },
        );
      }
    }

    await logViewingShareActivity({
      leadId: parsed.data.targetLeadId ?? access.lead.id,
      agentId: access.ctx.user.id,
      channel: parsed.data.channel,
    });

    return NextResponse.json({ ok: true });
  } catch (error: unknown) {
    const message =
      error instanceof Error ? error.message : "Internal server error";
    return NextResponse.json({ ok: false, error: message }, { status: 500 });
  }
}
