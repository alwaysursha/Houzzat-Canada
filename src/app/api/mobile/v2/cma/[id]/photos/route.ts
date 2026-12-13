/**
 * Native subject photos. Same private storage and revision check as the web studio.
 * Does not write listing inventory.
 */

import { randomUUID } from "node:crypto";
import { NextResponse } from "next/server";
import type { Prisma } from "@prisma/client";
import {
  authorizeMobileCmaWorkspace,
  canAccessCmaInWorkspace,
  findWorkspaceCma,
} from "@/lib/cma/access";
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

export async function POST(request: Request, ctx: Ctx) {
  const { id } = await ctx.params;
  const access = await authorizeMobileCmaWorkspace(request);
  if (!access.ok) {
    return NextResponse.json({ ok: false, code: access.code, message: access.message }, { status: access.status });
  }
  const report = await findWorkspaceCma({ id, workspaceId: access.workspaceId });
  if (
    !report ||
    !canAccessCmaInWorkspace({
      role: access.role,
      cmaAgentId: report.agentId,
      userId: access.userId,
    })
  ) {
    return NextResponse.json({ ok: false, code: "NOT_FOUND", message: "CMA not found" }, { status: 404 });
  }
  const body = (await request.json().catch(() => null)) as {
    jpegBase64?: string;
    width?: number;
    height?: number;
    expectedUpdatedAt?: string;
  } | null;
  const expected = body?.expectedUpdatedAt ? Date.parse(body.expectedUpdatedAt) : NaN;
  if (!Number.isFinite(expected) || expected !== report.updatedAt.getTime()) {
    return NextResponse.json(
      { ok: false, code: "REVISION_CONFLICT", message: "Report revision changed." },
      { status: 409 },
    );
  }
  const snapshot = parseSubjectSnapshot(report.subjectSnapshot);
  if (!snapshot) {
    return NextResponse.json({ ok: false, code: "NOT_FOUND", message: "Subject property could not be resolved" }, { status: 404 });
  }
  const photos = snapshot.photos ?? [];
  if (photos.length >= SUBJECT_PHOTO_MAX_COUNT) {
    return NextResponse.json({ ok: false, code: "VALIDATION_ERROR", message: "This report already has 12 photos." }, { status: 400 });
  }
  if (!body?.jpegBase64) {
    return NextResponse.json({ ok: false, code: "VALIDATION_ERROR", message: "Photo must be a JPEG." }, { status: 400 });
  }
  const prepared = prepareSubjectJpeg(new Uint8Array(Buffer.from(body.jpegBase64, "base64")));
  if (!prepared.ok) {
    return NextResponse.json({ ok: false, code: "VALIDATION_ERROR", message: prepared.message }, { status: 400 });
  }
  const photoId = randomUUID();
  const objectKey = buildSubjectPhotoKey({
    workspaceId: access.workspaceId,
    reportId: report.id,
    photoId,
  });
  if (!objectKey) {
    return NextResponse.json({ ok: false, code: "VALIDATION_ERROR", message: "Photo could not be stored." }, { status: 400 });
  }
  await putChatMediaObject({ objectKey, bytes: prepared.bytes, contentType: "image/jpeg" });
  const photo: SubjectPhotoRef = {
    id: photoId,
    objectKey,
    width: body.width && body.width > 0 ? Math.round(body.width) : 1,
    height: body.height && body.height > 0 ? Math.round(body.height) : 1,
    cover: photos.length === 0,
  };
  const next: CmaSubjectSnapshot = { ...snapshot, photos: [...photos, photo] };
  const updated = await prisma.cmaReport.update({
    where: { id: report.id },
    data: { subjectSnapshot: next as unknown as Prisma.InputJsonValue },
  });
  return NextResponse.json({
    ok: true,
    data: {
      updatedAt: updated.updatedAt.toISOString(),
      photo: { id: photo.id, cover: photo.cover },
    },
  });
}

export async function PATCH(request: Request, ctx: Ctx) {
  const { id } = await ctx.params;
  const access = await authorizeMobileCmaWorkspace(request);
  if (!access.ok) {
    return NextResponse.json({ ok: false, code: access.code, message: access.message }, { status: access.status });
  }
  const report = await findWorkspaceCma({ id, workspaceId: access.workspaceId });
  if (!report || !canAccessCmaInWorkspace({ role: access.role, cmaAgentId: report.agentId, userId: access.userId })) {
    return NextResponse.json({ ok: false, code: "NOT_FOUND", message: "CMA not found" }, { status: 404 });
  }
  const body = (await request.json().catch(() => null)) as {
    expectedUpdatedAt?: string;
    photoIds?: string[];
    coverId?: string;
  } | null;
  const expected = body?.expectedUpdatedAt ? Date.parse(body.expectedUpdatedAt) : NaN;
  if (!Number.isFinite(expected) || expected !== report.updatedAt.getTime()) {
    return NextResponse.json({ ok: false, code: "REVISION_CONFLICT", message: "Report revision changed." }, { status: 409 });
  }
  const snapshot = parseSubjectSnapshot(report.subjectSnapshot);
  const nextPhotos = orderSubjectPhotos(snapshot?.photos ?? [], body?.photoIds ?? [], body?.coverId ?? "");
  if (!snapshot || !nextPhotos) {
    return NextResponse.json({ ok: false, code: "VALIDATION_ERROR", message: "Photo order is invalid." }, { status: 400 });
  }
  const updated = await prisma.cmaReport.update({
    where: { id: report.id },
    data: { subjectSnapshot: { ...snapshot, photos: nextPhotos } as unknown as Prisma.InputJsonValue },
  });
  return NextResponse.json({
    ok: true,
    data: {
      updatedAt: updated.updatedAt.toISOString(),
      photos: nextPhotos.map((photo) => ({ id: photo.id, cover: photo.cover })),
    },
  });
}

export async function DELETE(request: Request, ctx: Ctx) {
  const { id } = await ctx.params;
  const access = await authorizeMobileCmaWorkspace(request);
  if (!access.ok) {
    return NextResponse.json({ ok: false, code: access.code, message: access.message }, { status: access.status });
  }
  const report = await findWorkspaceCma({ id, workspaceId: access.workspaceId });
  if (!report || !canAccessCmaInWorkspace({ role: access.role, cmaAgentId: report.agentId, userId: access.userId })) {
    return NextResponse.json({ ok: false, code: "NOT_FOUND", message: "CMA not found" }, { status: 404 });
  }
  const body = (await request.json().catch(() => null)) as {
    photoId?: string;
    expectedUpdatedAt?: string;
  } | null;
  const expected = body?.expectedUpdatedAt ? Date.parse(body.expectedUpdatedAt) : NaN;
  if (!Number.isFinite(expected) || expected !== report.updatedAt.getTime()) {
    return NextResponse.json({ ok: false, code: "REVISION_CONFLICT", message: "Report revision changed." }, { status: 409 });
  }
  const snapshot = parseSubjectSnapshot(report.subjectSnapshot);
  const photo = snapshot?.photos?.find((item) => item.id === body?.photoId);
  if (!snapshot || !photo || !body?.photoId) {
    return NextResponse.json({ ok: false, code: "NOT_FOUND", message: "Photo not found" }, { status: 404 });
  }
  if (!photoReferencedByDelivery(snapshot, photo.id)) {
    await deleteChatMediaObject(photo.objectKey);
  }
  const remaining = snapshot.photos?.filter((item) => item.id !== photo.id) ?? [];
  if (photo.cover && remaining[0]) remaining[0] = { ...remaining[0], cover: true };
  const updated = await prisma.cmaReport.update({
    where: { id: report.id },
    data: { subjectSnapshot: { ...snapshot, photos: remaining } as unknown as Prisma.InputJsonValue },
  });
  return NextResponse.json({
    ok: true,
    data: {
      updatedAt: updated.updatedAt.toISOString(),
      photos: remaining.map((item) => ({ id: item.id, cover: item.cover })),
    },
  });
}
