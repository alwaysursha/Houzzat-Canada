import { NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { peekEmailAccessToken } from "@/lib/auth/email-access";
import {
  EMAIL_ACCESS_COOKIE,
  EMAIL_ACCESS_COOKIE_MAX_AGE_SECONDS,
  emailAccessClick,
  isEmailAccessTokenShape,
} from "@/lib/auth/email-access-policy";
import { safeInternalCallbackUrl } from "@/lib/auth/safe-callback-url";
import { resolveHostnameWorkspaceForAuth } from "@/lib/auth/session-workspace-binding";
import { resolveTrustedRequestOrigin } from "@/lib/tenancy/resolve-trusted-request-origin";

function cookieOptions(maxAge: number) {
  return {
    httpOnly: true,
    sameSite: "lax" as const,
    path: "/",
    secure: process.env.NODE_ENV === "production",
    maxAge,
  };
}

/**
 * Move a token from the email URL into a host-only cookie.
 * Does not redeem the token. Email scanners that only GET this route
 * cannot create a session.
 */
export async function GET(request: Request) {
  const url = new URL(request.url);
  const trusted = resolveTrustedRequestOrigin(request);
  const origin = trusted.ok ? trusted.origin : url.origin;
  const token = url.searchParams.get("token")?.trim() ?? "";
  const nextPath = safeInternalCallbackUrl(url.searchParams.get("next"), "/");
  const destination = new URL(nextPath, origin);
  const presented = isEmailAccessTokenShape(token);
  const [session, host, peeked] = await Promise.all([
    auth(),
    resolveHostnameWorkspaceForAuth(request),
    presented ? peekEmailAccessToken(token) : Promise.resolve(null),
  ]);
  const click = emailAccessClick({
    sessionUserId: session?.user?.id ?? null,
    requestWorkspaceId: host.ok && !host.isPlatform ? host.workspaceId : null,
    token: peeked,
    tokenPresented: presented,
    nextPath,
    now: new Date(),
  });

  switch (click.go) {
    case "destination": {
      const response = NextResponse.redirect(destination);
      response.cookies.set(EMAIL_ACCESS_COOKIE, "", cookieOptions(0));
      return response;
    }
    case "sign-in": {
      const signIn = new URL("/auth/sign-in", origin);
      signIn.searchParams.set("callbackUrl", nextPath);
      signIn.searchParams.set("notice", "expired");
      const response = NextResponse.redirect(signIn);
      response.cookies.set(EMAIL_ACCESS_COOKIE, "", cookieOptions(0));
      return response;
    }
    case "confirm": {
      const confirm = new URL("/auth/email-access", origin);
      confirm.searchParams.set("next", nextPath);
      const response = NextResponse.redirect(confirm);
      if (presented) {
        response.cookies.set(
          EMAIL_ACCESS_COOKIE,
          token,
          cookieOptions(EMAIL_ACCESS_COOKIE_MAX_AGE_SECONDS),
        );
      }
      return response;
    }
    default: {
      const _exhaustive: never = click.go;
      return _exhaustive;
    }
  }
}
