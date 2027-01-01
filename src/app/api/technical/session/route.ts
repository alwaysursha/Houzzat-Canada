import { NextResponse } from "next/server";
import { listTechnicalStaffWorkspaces } from "@/lib/technical-support/workspaces";
import {
  createTechnicalSupportSession,
  mintTechnicalSupportHandoff,
} from "@/lib/technical-support/session";
import {
  requireTechnicalStaffWithMfa,
  sanitizeTechnicalNextPath,
  TechnicalStaffAuthError,
} from "@/lib/technical-support/staff-auth";

export const runtime = "nodejs";

export async function POST(request: Request) {
  try {
    const staff = await requireTechnicalStaffWithMfa(request);
    const body = (await request.json().catch(() => null)) as {
      workspaceId?: string;
      reason?: string;
      next?: string;
    } | null;
    const workspaceId = String(body?.workspaceId ?? "");
    const reason = String(body?.reason ?? "").trim();
    if (!workspaceId || reason.length < 4) {
      return NextResponse.json(
        { error: "Workspace and access reason are required" },
        { status: 400 },
      );
    }
    const workspaces = await listTechnicalStaffWorkspaces(staff.id);
    const workspace = workspaces.find((row) => row.id === workspaceId);
    if (!workspace) {
      return NextResponse.json({ error: "Workspace is not authorized" }, { status: 403 });
    }
    const session = await createTechnicalSupportSession({
      staffId: staff.id,
      workspaceId: workspace.id,
      hostname: workspace.hostname,
      reason,
    });
    const handoff = await mintTechnicalSupportHandoff({
      sessionId: session.id,
      hostname: workspace.hostname,
    });
    const next = sanitizeTechnicalNextPath(body?.next);
    const handoffUrl = `${workspace.origin}/api/technical/handoff?code=${encodeURIComponent(handoff.code)}&next=${encodeURIComponent(next)}`;
    return NextResponse.json({ handoffUrl, expiresAt: session.expiresAt });
  } catch (error) {
    if (error instanceof TechnicalStaffAuthError) {
      return NextResponse.json(
        { error: error.message, code: error.code },
        { status: error.status },
      );
    }
    if (error instanceof Error && error.message === "WORKSPACE_DENIED") {
      return NextResponse.json({ error: "Workspace is not authorized" }, { status: 403 });
    }
    return NextResponse.json({ error: "Unable to start technical session" }, { status: 500 });
  }
}
