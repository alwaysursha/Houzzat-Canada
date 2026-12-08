import { NextResponse } from "next/server";
import { PlatformApiError } from "@/lib/platform/api/handler";
import { runPlatformRouteWithOperator } from "@/lib/platform/api/route";
import {
  clearOwnerSignaturePhoto,
  replaceOwnerSignaturePhoto,
} from "@/lib/platform/agent/owner-signature-profile";
import { prisma } from "@/lib/prisma";

export const runtime = "nodejs";

type RouteContext = { params: Promise<{ workspaceId: string }> };

/**
 * MASTER_ADMIN — replace the owner portrait through the shared profile-photo store.
 * The owner is resolved on the server. Does not send activation email.
 */
export async function POST(request: Request, context: RouteContext) {
  const { workspaceId } = await context.params;
  let form: FormData;
  try {
    form = await request.formData();
  } catch {
    return NextResponse.json(
      { ok: false, code: "VALIDATION_ERROR", message: "File required." },
      { status: 400 },
    );
  }
  const file = form.get("file");
  const emailHeadshot = form.get("emailHeadshot");
  return runPlatformRouteWithOperator(async () => {
    if (!(file instanceof File)) {
      throw new PlatformApiError("File required.", 400, "VALIDATION_ERROR");
    }
    return replaceOwnerSignaturePhoto(
      prisma,
      workspaceId,
      file,
      emailHeadshot instanceof File ? emailHeadshot : null,
    );
  });
}

/** MASTER_ADMIN — remove the owner portrait. Does not send email. */
export async function DELETE(_request: Request, context: RouteContext) {
  const { workspaceId } = await context.params;
  return runPlatformRouteWithOperator(async () =>
    clearOwnerSignaturePhoto(prisma, workspaceId),
  );
}
