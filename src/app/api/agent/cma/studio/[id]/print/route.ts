/**
 * Authenticated preview and print of the same HTML the PDF renderer uses.
 */

import { NextResponse } from "next/server";
import { requireAgentContextForRequest } from "@/lib/agent";
import {
  canAccessCmaInWorkspace,
  findWorkspaceCma,
} from "@/lib/cma/access";
import { renderSavedCmaPrintHtml } from "@/lib/cma/pdf";

export const runtime = "nodejs";
export const maxDuration = 60;

type Ctx = { params: Promise<{ id: string }> };

export async function GET(request: Request, ctx: Ctx) {
  const { id } = await ctx.params;
  const agent = await requireAgentContextForRequest(request);
  if (!agent?.workspaceId || !agent.workspaceRole) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const report = await findWorkspaceCma({ id, workspaceId: agent.workspaceId });
  if (
    !report ||
    !canAccessCmaInWorkspace({
      role: agent.workspaceRole,
      cmaAgentId: report.agentId,
      userId: agent.user.id,
    })
  ) {
    return NextResponse.json({ error: "CMA not found" }, { status: 404 });
  }

  const result = await renderSavedCmaPrintHtml({
    reportId: report.id,
    workspaceId: agent.workspaceId,
  });
  if (!result.ok) {
    return NextResponse.json(
      { ok: false, code: result.code, message: result.message },
      { status: result.status },
    );
  }

  const print = new URL(request.url).searchParams.get("print") === "1";
  const html = print
    ? result.html.replace(
        "</body>",
        "<script>window.addEventListener('load',function(){var pending=[].filter.call(document.images,function(img){return !img.complete;});function go(){window.print();}if(!pending.length){go();return;}var left=pending.length;function done(){if(--left<=0) go();}pending.forEach(function(img){img.addEventListener('load',done);img.addEventListener('error',done);});});</script></body>",
      )
    : result.html;

  return new NextResponse(html, {
    status: 200,
    headers: {
      "Content-Type": "text/html; charset=utf-8",
      "Cache-Control": "no-store",
    },
  });
}
