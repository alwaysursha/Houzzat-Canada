import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import {
  decryptSecret,
  encryptSecret,
  generateTotpSecret,
  isLegacyHexTotpSecret,
  matchTotpCounter,
  technicalTotpOtpauthUri,
} from "@/lib/technical-support/crypto";
import { writeTechnicalAuditEvent } from "@/lib/technical-support/audit";
import { technicalMfaCookieOptions } from "@/lib/technical-support/cookies";
import { mfaCookieValue } from "@/lib/technical-support/mfa";
import { technicalMfaVerifyAllowed } from "@/lib/technical-support/mfa-rate-limit";
import {
  parseMfaSecretPayload,
  serializeMfaSecretPayload,
  totpCounterIsReplay,
} from "@/lib/technical-support/mfa-state";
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

function enrollmentPayload(email: string, secret: string) {
  return {
    secret,
    otpauth: technicalTotpOtpauthUri(email, secret),
  };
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
      const existing = staff.mfaSecretEnc
        ? parseMfaSecretPayload(decryptSecret(staff.mfaSecretEnc))
        : null;
      const secret =
        existing && !isLegacyHexTotpSecret(existing.secret)
          ? existing.secret
          : generateTotpSecret();
      if (!existing || existing.secret !== secret) {
        await prisma.technicalStaff.update({
          where: { id: staff.id },
          data: {
            mfaSecretEnc: encryptSecret(
              serializeMfaSecretPayload({ secret, lastCounter: null }),
            ),
          },
        });
      }
      return NextResponse.json(enrollmentPayload(staff.user.email, secret));
    }

    if (!(await technicalMfaVerifyAllowed(staff.id))) {
      return NextResponse.json(
        { error: "Too many authentication attempts. Try again later." },
        { status: 429 },
      );
    }

    const code = String(body?.code ?? "");
    const payload = staff.mfaSecretEnc
      ? parseMfaSecretPayload(decryptSecret(staff.mfaSecretEnc))
      : null;
    const matchedCounter = payload
      ? matchTotpCounter(payload.secret, code)
      : null;
    if (
      !payload ||
      matchedCounter == null ||
      totpCounterIsReplay(matchedCounter, payload.lastCounter)
    ) {
      await writeTechnicalAuditEvent({
        staffId: staff.id,
        action: "mfa_verify_failed",
        summary: "Technical staff MFA verification failed",
      });
      return NextResponse.json({ error: "Invalid authentication code" }, { status: 401 });
    }

    await prisma.technicalStaff.update({
      where: { id: staff.id },
      data: {
        mfaSecretEnc: encryptSecret(
          serializeMfaSecretPayload({
            secret: payload.secret,
            lastCounter: matchedCounter,
          }),
        ),
        ...(staff.mfaEnabledAt ? {} : { mfaEnabledAt: new Date() }),
      },
    });
    await writeTechnicalAuditEvent({
      staffId: staff.id,
      action: staff.mfaEnabledAt ? "mfa_verified" : "mfa_enrolled",
      summary: staff.mfaEnabledAt
        ? "Technical staff MFA verified"
        : "Technical staff MFA enrolled",
    });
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
