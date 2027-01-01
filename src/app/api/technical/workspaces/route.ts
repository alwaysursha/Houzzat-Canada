import { NextResponse } from "next/server";
import {
  requireTechnicalStaffWithMfa,
  TechnicalStaffAuthError,
} from "@/lib/technical-support/staff-auth";
import { listTechnicalStaffWorkspaces } from "@/lib/technical-support/workspaces";
import { readTechnicalAccessGlobalDisabled } from "@/lib/technical-support/session";

export const runtime = "nodejs";

export async function GET(request: Request) {
  try {
    const staff = await requireTechnicalStaffWithMfa(request);
    const globalDisabled = await readTechnicalAccessGlobalDisabled();
    const workspaces = globalDisabled
      ? []
      : await listTechnicalStaffWorkspaces(staff.id);
    return NextResponse.json({
      globalDisabled,
      workspaces,
    });
  } catch (error) {
    if (error instanceof TechnicalStaffAuthError) {
      return NextResponse.json(
        { error: error.message, code: error.code },
        { status: error.status },
      );
    }
    return NextResponse.json({ error: "Unable to load workspaces" }, { status: 500 });
  }
}
