import { NextResponse } from "next/server";
import { z } from "zod";
import { requireAgentViewingsAccess } from "@/lib/agent/properties/viewings-access";
import { saveProViewingsPlan } from "@/lib/mobile/v2/viewings-planner";
import { prisma } from "@/lib/prisma";

export const runtime = "nodejs";

const schema = z.object({
  tourId: z.string().min(1),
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
      return NextResponse.json({ error: "Invalid payload" }, { status: 400 });
    }

    const tour = await prisma.viewingTour.findFirst({
      where: {
        id: parsed.data.tourId,
        leadId: access.lead.id,
        workspaceId: access.ctx.workspaceId!,
      },
    });
    if (!tour) {
      return NextResponse.json(
        { error: "Viewing plan not found" },
        { status: 404 },
      );
    }

    const payload = await saveProViewingsPlan({
      tourId: parsed.data.tourId,
      leadId: access.lead.id,
      workspaceId: access.ctx.workspaceId!,
      agentId: access.ctx.user.id,
      customerId: access.lead.customerId,
      isUpdate: Boolean(tour.shareToken),
    });

    return NextResponse.json({ ok: true, tour: payload });
  } catch (error: unknown) {
    const message =
      error instanceof Error ? error.message : "Internal server error";
    return NextResponse.json({ ok: false, error: message }, { status: 500 });
  }
}
