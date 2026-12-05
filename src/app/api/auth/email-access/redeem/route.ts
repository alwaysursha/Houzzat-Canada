import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { signIn } from "@/lib/auth";
import { peekEmailAccessToken } from "@/lib/auth/email-access";
import {
  EMAIL_ACCESS_COOKIE,
  EMAIL_ACCESS_OTP_OFFER_COOKIE,
  EMAIL_ACCESS_PROVIDER_ID,
  shouldOfferPhoneOtp,
} from "@/lib/auth/email-access-policy";
import { safeInternalCallbackUrl } from "@/lib/auth/safe-callback-url";
import { prisma } from "@/lib/prisma";

function clearAccessCookie(response: NextResponse) {
  response.cookies.set(EMAIL_ACCESS_COOKIE, "", {
    httpOnly: true,
    sameSite: "lax",
    path: "/",
    secure: process.env.NODE_ENV === "production",
    maxAge: 0,
  });
}

/**
 * Redeem the cookie set by the email click. GET cannot redeem.
 * The page must call this from an explicit button.
 */
export async function POST(request: Request) {
  let nextRaw: string | null = null;
  try {
    const body = (await request.json()) as { next?: unknown };
    nextRaw = typeof body.next === "string" ? body.next : null;
  } catch {
    nextRaw = null;
  }
  const nextPath = safeInternalCallbackUrl(nextRaw, "/");
  const decoded = (await cookies()).get(EMAIL_ACCESS_COOKIE)?.value ?? "";

  const fail = NextResponse.json(
    { ok: false, callbackUrl: nextPath },
    { status: 400 },
  );
  clearAccessCookie(fail);
  if (!decoded) return fail;

  const peeked = await peekEmailAccessToken(decoded);
  try {
    const result = await signIn(EMAIL_ACCESS_PROVIDER_ID, {
      token: decoded,
      redirect: false,
    });
    if (result && typeof result === "object" && "error" in result && result.error) {
      return fail;
    }
  } catch {
    return fail;
  }

  const response = NextResponse.json({ ok: true, callbackUrl: nextPath });
  clearAccessCookie(response);
  if (peeked) {
    const row = await prisma.user.findFirst({
      where: { id: peeked.userId, workspaceId: peeked.workspaceId },
      select: { phoneE164: true, phoneOtpVerifiedAt: true },
    });
    if (
      row &&
      shouldOfferPhoneOtp({
        phoneE164: row.phoneE164,
        phoneOtpVerifiedAt: row.phoneOtpVerifiedAt,
      })
    ) {
      response.cookies.set(EMAIL_ACCESS_OTP_OFFER_COOKIE, "1", {
        httpOnly: false,
        sameSite: "lax",
        path: "/",
        secure: process.env.NODE_ENV === "production",
        maxAge: 30 * 60,
      });
    }
  }
  return response;
}
