/**
 * Mobile CMA address discovery. Same inventory read as the web studio.
 */

import { NextResponse } from "next/server";
import { authorizeMobileCmaWorkspace } from "@/lib/cma/access";
import { discoverStudioSubject } from "@/lib/cma/studio-discover";

export const runtime = "nodejs";

export async function GET(request: Request) {
  const access = await authorizeMobileCmaWorkspace(request);
  if (!access.ok) {
    return NextResponse.json(
      { ok: false, code: access.code, message: access.message },
      { status: access.status },
    );
  }
  const url = new URL(request.url);
  const result = await discoverStudioSubject({
    query: url.searchParams.get("q"),
    mlsNumber: url.searchParams.get("mls"),
    workspaceId: access.workspaceId,
  });
  return NextResponse.json({ ok: true, data: result });
}
