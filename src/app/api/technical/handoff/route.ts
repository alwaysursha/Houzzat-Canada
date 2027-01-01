import { NextResponse } from "next/server";
import { extractTrustedRequestHostname } from "@/lib/tenancy/extract-request-hostname";
import { technicalSupportCookieOptions } from "@/lib/technical-support/cookies";
import { TECHNICAL_SUPPORT_COOKIE } from "@/lib/technical-support/policy";
import {
  consumeTechnicalSupportHandoff,
  supportCookieValue,
} from "@/lib/technical-support/session";
import { sanitizeTechnicalNextPath } from "@/lib/technical-support/staff-auth";

export const runtime = "nodejs";

export async function GET(request: Request) {
  const url = new URL(request.url);
  const code = url.searchParams.get("code") ?? "";
  const hostname = extractTrustedRequestHostname(request);
  if (!code || !hostname) {
    return new NextResponse("This technical access link is not valid.", {
      status: 404,
    });
  }
  const session = await consumeTechnicalSupportHandoff({ code, hostname });
  if (!session) {
    return new NextResponse("This technical access link is not valid.", {
      status: 404,
    });
  }
  const next = sanitizeTechnicalNextPath(url.searchParams.get("next"));
  const response = NextResponse.redirect(new URL(next, request.url));
  response.cookies.set(
    TECHNICAL_SUPPORT_COOKIE,
    supportCookieValue(session.id),
    technicalSupportCookieOptions(),
  );
  return response;
}
