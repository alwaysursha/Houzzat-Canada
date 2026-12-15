/**
 * Stream one subject photo to an agent who can read this CMA.
 * The object key must belong to this workspace and this report.
 */

import { NextResponse } from "next/server";
import { requireAgentContextForRequest } from "@/lib/agent";
import { canAccessCmaInWorkspace, findWorkspaceCma } from "@/lib/cma/access";
import { parseSubjectSnapshot } from "@/lib/cma/schema";
import { subjectPhotoKeyMatches } from "@/lib/cma/subject-photo";
import { getChatMediaObject } from "@/lib/chat/voice-notes/storage";

export const runtime = "nodejs";

type Ctx = { params: Promise<{ id: string; photoId: string }> };

export async function GET(request: Request, ctx: Ctx) {
  const { id, photoId } = await ctx.params;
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
  const snapshot = parseSubjectSnapshot(report.subjectSnapshot);
  const photo = snapshot?.photos?.find((item) => item.id === photoId);
  if (
    !photo ||
    !subjectPhotoKeyMatches({
      objectKey: photo.objectKey,
      workspaceId: agent.workspaceId,
      reportId: report.id,
      photoId,
    })
  ) {
    return NextResponse.json({ error: "Photo not found" }, { status: 404 });
  }
  const object = await getChatMediaObject({ objectKey: photo.objectKey });
  if (!object) return NextResponse.json({ error: "Photo not found" }, { status: 404 });
  return new NextResponse(Buffer.from(object.bytes), {
    status: 200,
    headers: {
      "Content-Type": "image/jpeg",
      "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
