import { NextResponse } from "next/server";
import { z } from "zod";
import { requireAgentViewingsAccess } from "@/lib/agent/properties/viewings-access";
import {
  buildProTourResponse,
  optimizeProTour,
} from "@/lib/mobile/v2/viewings-planner";
import { prisma } from "@/lib/prisma";

export const runtime = "nodejs";

const schema = z.object({
  tourId: z.string().min(1),
  reorder: z.boolean().default(true),
});

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  try {
    const { id } = await context.params;
    const access = await requireAgentViewingsAccess(request, id);
    if (!access.ok) return access.response;

    let json: unknown = {};
    try {
      json = await request.json();
    } catch {
      json = {};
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

    try {
      await optimizeProTour({
        tourId: parsed.data.tourId,
        reorder: parsed.data.reorder,
      });
    } catch (error: unknown) {
      const message = error instanceof Error ? error.message : "Optimize failed";
      if (message === "NO_STOPS") {
        return NextResponse.json(
          { error: "Add at least one property before calculating the route." },
          { status: 400 },
        );
      }
      if (message.startsWith("MISSING_COORDS:")) {
        return NextResponse.json(
          { error: "A selected property is missing map coordinates." },
          { status: 400 },
        );
      }
      throw error;
    }

    const payload = await buildProTourResponse(parsed.data.tourId);
    return NextResponse.json({ ok: true, tour: payload });
  } catch (error: unknown) {
    const message =
      error instanceof Error ? error.message : "Internal server error";
    return NextResponse.json({ ok: false, error: message }, { status: 500 });
  }
}
