import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import {
  decryptSecret,
  encryptSecret,
  generateTotpSecret,
  verifyTotp,
} from "@/lib/technical-support/crypto";
import { technicalMfaCookieOptions } from "@/lib/technical-support/cookies";
import { mfaCookieValue } from "@/lib/technical-support/mfa";
import { TECHNICAL_MFA_COOKIE } from "@/lib/technical-support/policy";
import {
  requireTechnicalStaff,
  TechnicalStaffAuthError,
} from "@/lib/technical-support/staff-auth";

export const runtime = "nodejs";

function errorResponse(error: unknown) {
  if (error instanceof TechnicalStaffAuthError) {
    return NextResponse.json(
      { error: error.message, code: error.code },
      { status: error.status },
    );
  }
  return NextResponse.json({ error: "Unable to complete MFA" }, { status: 500 });
}

export async function POST(request: Request) {
  try {
    const staff = await requireTechnicalStaff(request);
    const body = (await request.json().catch(() => null)) as {
      action?: string;
      code?: string;
    } | null;
    if (body?.action === "enroll") {
      if (staff.mfaEnabledAt) {
        return NextResponse.json({ error: "MFA already enabled" }, { status: 409 });
      }
      const secret = generateTotpSecret();
      await prisma.technicalStaff.update({
        where: { id: staff.id },
        data: { mfaSecretEnc: encryptSecret(secret) },
      });
      return NextResponse.json({
        secret,
        otpauth: `otpauth://totp/HouzzatPRO:${encodeURIComponent(staff.user.email)}?secret=${secret}&issuer=HouzzatPRO&digits=6&period=30`,
      });
    }

    const code = String(body?.code ?? "");
    const secret = staff.mfaSecretEnc ? decryptSecret(staff.mfaSecretEnc) : null;
    if (!secret || !verifyTotp(secret, code)) {
      return NextResponse.json({ error: "Invalid authentication code" }, { status: 401 });
    }
    if (!staff.mfaEnabledAt) {
      await prisma.technicalStaff.update({
        where: { id: staff.id },
        data: { mfaEnabledAt: new Date() },
      });
    }
    const response = NextResponse.json({ ok: true });
    response.cookies.set(
      TECHNICAL_MFA_COOKIE,
      mfaCookieValue(staff.id),
      technicalMfaCookieOptions(),
    );
    return response;
  } catch (error) {
    return errorResponse(error);
  }
}
