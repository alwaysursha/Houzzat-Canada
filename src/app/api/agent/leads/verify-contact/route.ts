import { NextResponse } from "next/server";
import { z } from "zod";
import { canAccessLead, requireAgentContextFromRequest } from "@/lib/agent";
import { applyAgentContactVerification } from "@/lib/crm/agent-contact-verification";
import { prisma } from "@/lib/prisma";

const schema = z.object({
  leadId: z.string().min(1),
  channel: z.enum(["email", "phone"]),
  verified: z.boolean(),
});

export async function POST(request: Request) {
  const ctx = await requireAgentContextFromRequest(request);
  if (!ctx) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const body = await request.json();
  const parsed = schema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid payload" }, { status: 400 });
  }

  const lead = await prisma.lead.findUnique({
    where: { id: parsed.data.leadId },
    select: {
      id: true,
      organizationId: true,
      workspaceId: true,
      assignedAgentId: true,
      customerId: true,
    },
  });

  if (!lead || !canAccessLead(ctx, lead) || !lead.customerId) {
    return NextResponse.json({ error: "Not found" }, { status: 404 });
  }

  const accountBody =
    parsed.data.channel === "email"
      ? parsed.data.verified
        ? "Account set to Verified Unlocked by agent"
        : "Account set to Unverified by agent"
      : `phone ${parsed.data.verified ? "verified" : "unverified"} by agent`;

  await applyAgentContactVerification({
    leadId: lead.id,
    customerId: lead.customerId,
    agentId: ctx.user.id,
    agentName: ctx.user.name ?? null,
    channel: parsed.data.channel,
    verified: parsed.data.verified,
    accountBody,
  });

  return NextResponse.json({ ok: true });
}
