/**
 * Agent CMA address discovery. Reads MLS inventory. Does not write listings.
 */

import { NextResponse } from "next/server";
import { requireAgentContextForRequest } from "@/lib/agent";
import { discoverStudioSubject } from "@/lib/cma/studio-discover";

export const runtime = "nodejs";

export async function GET(request: Request) {
  const agent = await requireAgentContextForRequest(request);
  if (!agent?.workspaceId) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const url = new URL(request.url);
  const result = await discoverStudioSubject({
    query: url.searchParams.get("q"),
    mlsNumber: url.searchParams.get("mls"),
    workspaceId: agent.workspaceId,
  });
  return NextResponse.json(result);
}
