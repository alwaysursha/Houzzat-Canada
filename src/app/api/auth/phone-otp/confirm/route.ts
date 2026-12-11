import { NextResponse } from "next/server";
import { z } from "zod";
import { requireCustomerUser } from "@/lib/account";
import { resolveStoredContactUpdateRequest } from "@/lib/agent/contact-update-request";
import { verifyPhoneOtp } from "@/lib/auth/phone-otp";
import { recordPhoneOtpVerifiedActivity } from "@/lib/crm/verification-activity";
import { prisma } from "@/lib/prisma";

const schema = z.object({
  code: z.string().trim().min(4).max(12),
});

/**
 * Confirm a mobile OTP after the customer already has a session.
 * Does not send SMS and does not create a session by itself.
 */
export async function POST(request: Request) {
  const user = await requireCustomerUser();
  if (!user?.workspaceId) {
    return NextResponse.json({ error: "Sign in required." }, { status: 401 });
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid request." }, { status: 400 });
  }
  const parsed = schema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Enter the 6-digit code." },
      { status: 400 },
    );
  }

  const result = await verifyPhoneOtp({
    db: prisma,
    workspaceId: user.workspaceId,
    userId: user.id,
    code: parsed.data.code,
  });
  if (!result.ok) {
    return NextResponse.json(
      { error: result.error },
      { status: result.status },
    );
  }
  await resolveStoredContactUpdateRequest({
    customerId: user.id,
    channel: "phone",
    otpPhone: result.phoneE164,
  });
  await recordPhoneOtpVerifiedActivity(user.id);
  return NextResponse.json({ ok: true });
}
