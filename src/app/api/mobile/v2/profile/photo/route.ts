/**
 * POST/DELETE /api/mobile/v2/profile/photo
 * The token user only. Client user ids are ignored.
 * Reuses uploadAgentUserProfilePhoto / removeAgentUserProfilePhoto.
 */

import { NextResponse } from "next/server";
import { OwnerActivationError } from "@/lib/platform/activation/errors";
import {
  removeAgentUserProfilePhoto,
  uploadAgentUserProfilePhoto,
} from "@/lib/tenancy/branding-assets/agent-user-profile-photo";
import {
  BrandingStorageNotConfiguredError,
  BRANDING_STORAGE_NOT_CONFIGURED,
} from "@/lib/tenancy/branding-assets/storage";
import { authorizeMobileWorkspaceAccess } from "@/lib/mobile/v2/workspace-access";

export const runtime = "nodejs";

function mapError(error: unknown) {
  if (error instanceof OwnerActivationError) {
    return NextResponse.json(
      { ok: false, code: "VALIDATION_ERROR", message: error.message },
      { status: error.status },
    );
  }
  if (error instanceof BrandingStorageNotConfiguredError) {
    return NextResponse.json(
      {
        ok: false,
        code: "SERVER_ERROR",
        message: error.message,
        storage: BRANDING_STORAGE_NOT_CONFIGURED,
      },
      { status: error.status },
    );
  }
  return NextResponse.json(
    { ok: false, code: "SERVER_ERROR", message: "Could not update photo." },
    { status: 500 },
  );
}

export async function POST(request: Request) {
  const access = await authorizeMobileWorkspaceAccess(request);
  if (!access.ok) {
    return NextResponse.json(
      { ok: false, code: access.code, message: access.message },
      { status: access.status },
    );
  }
  try {
    const form = await request.formData();
    const file = form.get("file");
    if (!(file instanceof File)) {
      return NextResponse.json(
        { ok: false, code: "VALIDATION_ERROR", message: "File required." },
        { status: 400 },
      );
    }
    const result = await uploadAgentUserProfilePhoto({
      workspaceId: access.workspaceId,
      userId: access.userId,
      file,
    });
    return NextResponse.json({
      ok: true,
      data: {
        image: result.image,
        agentProfilePhotoUrl: result.image,
        websitePortraitUrl: result.agentProfilePhotoUrl,
      },
    });
  } catch (error) {
    return mapError(error);
  }
}

export async function DELETE(request: Request) {
  const access = await authorizeMobileWorkspaceAccess(request);
  if (!access.ok) {
    return NextResponse.json(
      { ok: false, code: access.code, message: access.message },
      { status: access.status },
    );
  }
  try {
    const result = await removeAgentUserProfilePhoto({
      workspaceId: access.workspaceId,
      userId: access.userId,
    });
    return NextResponse.json({
      ok: true,
      data: { image: result.image },
    });
  } catch (error) {
    return mapError(error);
  }
}
