/**
 * GET /api/mobile/v2/command-centre/summary
 * Owner and admin only. Same loader as the website Command Centre page.
 * The client must call this only after Command Centre is opened.
 */

import { NextResponse } from "next/server";
import { loadTenantCommandCentreStats } from "@/lib/admin/tenant-hq-deferred";
import { canAccessTenantCommandCentreRole } from "@/lib/admin/tenant-command-centre-auth";
import { isDatabaseUnavailableError } from "@/lib/errors";
import { authorizeMobileWorkspaceAccess } from "@/lib/mobile/v2/workspace-access";

export const runtime = "nodejs";

export async function GET(request: Request) {
  try {
    const access = await authorizeMobileWorkspaceAccess(request);
    if (!access.ok) {
      return NextResponse.json(
        { ok: false, code: access.code, message: access.message },
        { status: access.status },
      );
    }
    if (!canAccessTenantCommandCentreRole(access.role)) {
      return NextResponse.json(
        { ok: false, code: "WORKSPACE_FORBIDDEN", message: "Forbidden" },
        { status: 403 },
      );
    }
    const stats = await loadTenantCommandCentreStats(access.workspaceId);
    return NextResponse.json({
      ok: true,
      data: {
        ...stats,
        recentLeadActivity: stats.recentLeadActivity.map((row) => ({
          ...row,
          createdAt: row.createdAt.toISOString(),
        })),
      },
    });
  } catch (error) {
    if (isDatabaseUnavailableError(error)) {
      return NextResponse.json(
        { ok: false, code: "SERVER_ERROR", message: "Failed to load" },
        { status: 503 },
      );
    }
    return NextResponse.json(
      { ok: false, code: "SERVER_ERROR", message: "Failed to load" },
      { status: 500 },
    );
  }
}
