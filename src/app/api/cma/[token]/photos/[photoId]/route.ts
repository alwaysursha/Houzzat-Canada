/**
 * Subject photo for a public CMA link.
 * The token must be open, and the photo must be on that report.
 * Comparable MLS photos are not served here.
 */

import { NextResponse } from "next/server";
import { decidePublicCmaAccess } from "@/lib/cma/public-cma-access";
import { reportForPublicDelivery } from "@/lib/cma/published-revision";
import { parseSubjectSnapshot } from "@/lib/cma/schema";
import { subjectPhotoKeyMatches } from "@/lib/cma/subject-photo";
import { getChatMediaObject } from "@/lib/chat/voice-notes/storage";

export const runtime = "nodejs";

type Ctx = { params: Promise<{ token: string; photoId: string }> };

export async function GET(_request: Request, ctx: Ctx) {
  const { token, photoId } = await ctx.params;
  const decision = await decidePublicCmaAccess(token);
  if (!decision || decision.denial || !decision.report.workspaceId) {
    return NextResponse.json({ error: "Photo not found" }, { status: 404 });
  }
  const report = decision.report;
  const workspaceId = report.workspaceId;
  if (!workspaceId) {
    return NextResponse.json({ error: "Photo not found" }, { status: 404 });
  }
  const delivered = parseSubjectSnapshot(reportForPublicDelivery(report).subjectSnapshot);
  const photo = delivered?.photos?.find((item) => item.id === photoId);
  if (
    !photo ||
    !subjectPhotoKeyMatches({
      objectKey: photo.objectKey,
      workspaceId,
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
