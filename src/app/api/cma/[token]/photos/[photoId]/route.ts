/**
 * Subject photo for a public CMA link.
 * The token must be open, and the photo must be on that report.
 * Comparable MLS photos are not served here.
 */

import { NextResponse } from "next/server";
import { reportForPublicDelivery } from "@/lib/cma/published-revision";
import { parseSubjectSnapshot } from "@/lib/cma/schema";
import { shareLinkState } from "@/lib/cma/share-access";
import { subjectPhotoKeyMatches } from "@/lib/cma/subject-photo";
import { getChatMediaObject } from "@/lib/chat/voice-notes/storage";
import { prisma } from "@/lib/prisma";

export const runtime = "nodejs";

type Ctx = { params: Promise<{ token: string; photoId: string }> };

export async function GET(_request: Request, ctx: Ctx) {
  const { token, photoId } = await ctx.params;
  const report = await prisma.cmaReport.findUnique({ where: { token } });
  if (!report?.workspaceId) {
    return NextResponse.json({ error: "Photo not found" }, { status: 404 });
  }
  const snapshot = parseSubjectSnapshot(report.subjectSnapshot);
  const delivered = parseSubjectSnapshot(reportForPublicDelivery(report).subjectSnapshot);
  const access = shareLinkState({
    revokedAt: report.revokedAt,
    shareExpiresAt: snapshot?.shareExpiresAt,
    now: new Date(),
  });
  const photo = delivered?.photos?.find((item) => item.id === photoId);
  if (
    access !== "open" ||
    !photo ||
    !subjectPhotoKeyMatches({
      objectKey: photo.objectKey,
      workspaceId: report.workspaceId,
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
