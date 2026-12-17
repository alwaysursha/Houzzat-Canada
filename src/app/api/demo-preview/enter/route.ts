import { NextResponse } from "next/server";
import { verifyDemoPreviewHandoff } from "@/lib/listings/demo/preview-handoff";
import { prisma } from "@/lib/prisma";
import { extractTrustedRequestHostname } from "@/lib/tenancy/extract-request-hostname";
import {
  OWNER_TEMPLATE_PREVIEW_COOKIE,
  OWNER_TEMPLATE_PREVIEW_TTL_SEC,
  ownerTemplatePreviewCookieOptions,
  previewSigningSecret,
  signOwnerTemplatePreviewCookie,
} from "@/lib/tenancy/owner-template-preview";
import { requireValidPreviewableThemeId } from "@/lib/tenancy/templates";

export const runtime = "nodejs";

/**
 * Runs on the workspace hostname. Sets the existing preview cookie, then
 * sends the browser to the homepage. Later pages on this host send that cookie.
 */
export async function GET(request: Request) {
  const token = new URL(request.url).searchParams.get("token");
  const handoff = verifyDemoPreviewHandoff(token, previewSigningSecret());
  const hostname = extractTrustedRequestHostname(request);
  if (!handoff || !hostname) {
    return new Response("This preview link is not valid.", { status: 404 });
  }

  const domain = await prisma.workspaceDomain.findUnique({
    where: { hostname },
    select: {
      status: true,
      workspaceId: true,
      workspace: {
        select: {
          status: true,
          branding: { select: { themeId: true } },
        },
      },
    },
  });
  if (
    !domain ||
    domain.status !== "ACTIVE" ||
    domain.workspace.status !== "ACTIVE" ||
    domain.workspaceId !== handoff.workspaceId
  ) {
    return new Response("This preview link is not valid.", { status: 404 });
  }

  let themeId: string;
  try {
    themeId = requireValidPreviewableThemeId(domain.workspace.branding?.themeId ?? "");
  } catch {
    return new Response("This workspace theme cannot start a protected preview.", { status: 409 });
  }

  const response = NextResponse.redirect(new URL("/", request.url));
  response.cookies.set(
    OWNER_TEMPLATE_PREVIEW_COOKIE,
    signOwnerTemplatePreviewCookie({ workspaceId: domain.workspaceId, themeId }),
    ownerTemplatePreviewCookieOptions(OWNER_TEMPLATE_PREVIEW_TTL_SEC),
  );
  return response;
}
