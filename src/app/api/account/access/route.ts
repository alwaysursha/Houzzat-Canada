import { NextResponse } from "next/server";
import { resolveClientAccess } from "@/lib/account-access";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { userIsTechnicalStaff } from "@/lib/technical-support/credentials";

/** Public access snapshot for client gates (visitor / grace / verify-locked). */
export async function GET() {
  const session = await auth();
  const userId = session?.user?.id;
  if (!userId) {
    return NextResponse.json({
      kind: "visitor" as const,
      isSignedIn: false,
      hasClientAccess: false,
      needsEmailVerification: false,
      email: null,
    });
  }

  if (await userIsTechnicalStaff(userId)) {
    return NextResponse.json({
      kind: "visitor" as const,
      isSignedIn: true,
      hasClientAccess: false,
      needsEmailVerification: false,
      email: session.user.email ?? null,
      technicalStaff: true,
    });
  }

  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: {
      id: true,
      email: true,
      emailVerified: true,
      createdAt: true,
    },
  });

  const access = resolveClientAccess(user);
  return NextResponse.json({
    ...access,
    email: user?.email ?? session.user.email ?? null,
  });
}
