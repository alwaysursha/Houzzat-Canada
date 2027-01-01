import { NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { extractTrustedRequestHostname } from "@/lib/tenancy/extract-request-hostname";
import {
  isTechnicalStaffAuthHost,
  technicalStaffStatusForUser,
} from "@/lib/technical-support/staff-auth";

export const runtime = "nodejs";

export async function GET(request: Request) {
  const hostname = extractTrustedRequestHostname(request);
  if (!isTechnicalStaffAuthHost(hostname)) {
    return NextResponse.json({ technicalStaff: false }, { status: 404 });
  }
  const session = await auth();
  if (!session?.user?.id) {
    return NextResponse.json({ technicalStaff: false }, { status: 401 });
  }
  return NextResponse.json(await technicalStaffStatusForUser(session.user.id));
}
