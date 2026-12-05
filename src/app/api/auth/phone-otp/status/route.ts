import { NextResponse } from "next/server";
import { requireCustomerUser } from "@/lib/account";
import { shouldOfferPhoneOtp } from "@/lib/auth/email-access-policy";
import { prisma } from "@/lib/prisma";

export async function GET() {
  const user = await requireCustomerUser();
  if (!user?.workspaceId) {
    return NextResponse.json({ offer: false });
  }
  const row = await prisma.user.findFirst({
    where: { id: user.id, workspaceId: user.workspaceId },
    select: { phoneE164: true, phoneOtpVerifiedAt: true },
  });
  return NextResponse.json({
    offer: row
      ? shouldOfferPhoneOtp({
          phoneE164: row.phoneE164,
          phoneOtpVerifiedAt: row.phoneOtpVerifiedAt,
        })
      : false,
  });
}
