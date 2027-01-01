import { NextResponse } from "next/server";
import { HOUZZATPRO_APP_BOOTSTRAP_ORIGIN } from "@/lib/tenancy/platform-hostname";
import { writeTechnicalAuditEvent } from "@/lib/technical-support/audit";
import { technicalClearedCookieOptions } from "@/lib/technical-support/cookies";
import { TECHNICAL_SUPPORT_COOKIE } from "@/lib/technical-support/policy";
import {
  endTechnicalSupportSession,
  readSupportSessionIdFromCookies,
  resolveTechnicalSupportSession,
} from "@/lib/technical-support/session";

export const runtime = "nodejs";

export async function POST(request: Request) {
  const support = await resolveTechnicalSupportSession(request);
  const sessionId = support?.sessionId ?? (await readSupportSessionIdFromCookies());
  if (sessionId) {
    await endTechnicalSupportSession(sessionId);
    if (support) {
      await writeTechnicalAuditEvent({
        staffId: support.staffId,
        sessionId: support.sessionId,
        workspaceId: support.workspaceId,
        hostname: support.hostname,
        action: "session_end",
        summary: "Technical support session ended",
      });
    }
  }
  const response = NextResponse.json({
    ok: true,
    redirectTo: `${HOUZZATPRO_APP_BOOTSTRAP_ORIGIN}/pro/technical`,
  });
  response.cookies.set(
    TECHNICAL_SUPPORT_COOKIE,
    "",
    technicalClearedCookieOptions(),
  );
  return response;
}
