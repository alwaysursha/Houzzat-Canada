/**
 * Tenant-scoped subject photos for one CMA draft.
 * Bytes go to private media storage. Listing inventory is not written.
 */

import { randomUUID } from "node:crypto";
import { NextResponse } from "next/server";
import type { Prisma } from "@prisma/client";
import { requireAgentContextForRequest } from "@/lib/agent";
import { canAccessCmaInWorkspace, findWorkspaceCma } from "@/lib/cma/access";
import { photoReferencedByDelivery } from "@/lib/cma/published-revision";
import { parseSubjectSnapshot, type CmaSubjectSnapshot } from "@/lib/cma/schema";
import {
  SUBJECT_PHOTO_MAX_COUNT,
  buildSubjectPhotoKey,
  orderSubjectPhotos,
  prepareSubjectJpeg,
  type SubjectPhotoRef,
} from "@/lib/cma/subject-photo";
import { deleteChatMediaObject, putChatMediaObject } from "@/lib/chat/voice-notes/storage";
import { prisma } from "@/lib/prisma";

export const runtime = "nodejs";

type Ctx = { params: Promise<{ id: string }> };

async function owned(request: Request, id: string) {
  const agent = await requireAgentContextForRequest(request);
  if (!agent?.workspaceId || !agent.workspaceRole) {
    return { error: "Unauthorized" as const, status: 401 as const };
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
    return { error: "CMA not found" as const, status: 404 as const };
  }
  return { agent, report };
}

function revisionConflict(updatedAt: Date, expected: string | null): boolean {
  if (!expected) return true;
  const parsed = Date.parse(expected);
  return !Number.isFinite(parsed) || parsed !== updatedAt.getTime();
}

export async function POST(request: Request, ctx: Ctx) {
  const { id } = await ctx.params;
  const loaded = await owned(request, id);
  if ("error" in loaded) {
    return NextResponse.json({ error: loaded.error }, { status: loaded.status });
  }
  const contentType = request.headers.get("content-type") ?? "";
  let raw: Uint8Array;
  let width = Number(request.headers.get("x-photo-width") ?? "1");
  let height = Number(request.headers.get("x-photo-height") ?? "1");
  if (contentType.includes("application/json")) {
    const body = (await request.json().catch(() => null)) as {
      jpegBase64?: string;
      width?: number;
      height?: number;
      expectedUpdatedAt?: string;
    } | null;
    if (revisionConflict(loaded.report.updatedAt, body?.expectedUpdatedAt ?? null)) {
      return NextResponse.json({ error: "Report revision changed." }, { status: 409 });
    }
    if (!body?.jpegBase64) {
      return NextResponse.json({ error: "Photo must be a JPEG." }, { status: 400 });
    }
    raw = new Uint8Array(Buffer.from(body.jpegBase64, "base64"));
    width = body.width ?? width;
    height = body.height ?? height;
  } else {
    if (revisionConflict(loaded.report.updatedAt, request.headers.get("x-cma-revision"))) {
      return NextResponse.json({ error: "Report revision changed." }, { status: 409 });
    }
    raw = new Uint8Array(await request.arrayBuffer());
  }
  const snapshot = parseSubjectSnapshot(loaded.report.subjectSnapshot);
  if (!snapshot) {
    return NextResponse.json({ error: "Subject property could not be resolved" }, { status: 404 });
  }
  const photos = snapshot.photos ?? [];
  if (photos.length >= SUBJECT_PHOTO_MAX_COUNT) {
    return NextResponse.json({ error: "This report already has 12 photos." }, { status: 400 });
  }
  const prepared = prepareSubjectJpeg(raw);
  if (!prepared.ok) {
    return NextResponse.json({ error: prepared.message }, { status: 400 });
  }
  const photoId = randomUUID();
  const objectKey = buildSubjectPhotoKey({
    workspaceId: loaded.agent.workspaceId!,
    reportId: loaded.report.id,
    photoId,
  });
  if (!objectKey) {
    return NextResponse.json({ error: "Photo could not be stored." }, { status: 400 });
  }
  await putChatMediaObject({
    objectKey,
    bytes: prepared.bytes,
    contentType: "image/jpeg",
  });
  const photo: SubjectPhotoRef = {
    id: photoId,
    objectKey,
    width: Number.isFinite(width) && width > 0 ? Math.round(width) : 1,
    height: Number.isFinite(height) && height > 0 ? Math.round(height) : 1,
    cover: photos.length === 0,
  };
  const next: CmaSubjectSnapshot = { ...snapshot, photos: [...photos, photo] };
  const updated = await prisma.cmaReport.update({
    where: { id: loaded.report.id },
    data: { subjectSnapshot: next as unknown as Prisma.InputJsonValue },
  });
  return NextResponse.json({
    updatedAt: updated.updatedAt.toISOString(),
    photo: { id: photo.id, cover: photo.cover, width: photo.width, height: photo.height },
  });
}

export async function PATCH(request: Request, ctx: Ctx) {
  const { id } = await ctx.params;
  const loaded = await owned(request, id);
  if ("error" in loaded) {
    return NextResponse.json({ error: loaded.error }, { status: loaded.status });
  }
  const body = (await request.json().catch(() => null)) as {
    expectedUpdatedAt?: string;
    photoIds?: string[];
    coverId?: string;
  } | null;
  if (revisionConflict(loaded.report.updatedAt, body?.expectedUpdatedAt ?? null)) {
    return NextResponse.json({ error: "Report revision changed." }, { status: 409 });
  }
  const snapshot = parseSubjectSnapshot(loaded.report.subjectSnapshot);
  if (!snapshot?.photos) {
    return NextResponse.json({ error: "No photos to reorder." }, { status: 400 });
  }
  const nextPhotos = orderSubjectPhotos(
    snapshot.photos,
    body?.photoIds ?? [],
    body?.coverId ?? "",
  );
  if (!nextPhotos) {
    return NextResponse.json({ error: "Photo order is invalid." }, { status: 400 });
  }
  const updated = await prisma.cmaReport.update({
    where: { id: loaded.report.id },
    data: {
      subjectSnapshot: { ...snapshot, photos: nextPhotos } as unknown as Prisma.InputJsonValue,
    },
  });
  return NextResponse.json({
    updatedAt: updated.updatedAt.toISOString(),
    photos: nextPhotos.map((photo) => ({ id: photo.id, cover: photo.cover })),
  });
}

export async function DELETE(request: Request, ctx: Ctx) {
  const { id } = await ctx.params;
  const loaded = await owned(request, id);
  if ("error" in loaded) {
    return NextResponse.json({ error: loaded.error }, { status: loaded.status });
  }
  const url = new URL(request.url);
  const photoId = url.searchParams.get("photoId") ?? "";
  const expected = url.searchParams.get("expectedUpdatedAt");
  if (revisionConflict(loaded.report.updatedAt, expected)) {
    return NextResponse.json({ error: "Report revision changed." }, { status: 409 });
  }
  const snapshot = parseSubjectSnapshot(loaded.report.subjectSnapshot);
  const photo = snapshot?.photos?.find((item) => item.id === photoId);
  if (!snapshot || !photo) {
    return NextResponse.json({ error: "Photo not found." }, { status: 404 });
  }
  if (!photoReferencedByDelivery(snapshot, photoId)) {
    await deleteChatMediaObject(photo.objectKey);
  }
  const remaining = snapshot.photos!.filter((item) => item.id !== photoId);
  if (photo.cover && remaining[0]) remaining[0] = { ...remaining[0], cover: true };
  const updated = await prisma.cmaReport.update({
    where: { id: loaded.report.id },
    data: {
      subjectSnapshot: { ...snapshot, photos: remaining } as unknown as Prisma.InputJsonValue,
    },
  });
  return NextResponse.json({
    updatedAt: updated.updatedAt.toISOString(),
    photos: remaining.map((item) => ({ id: item.id, cover: item.cover })),
  });
}
