/**
 * Staging-only synthetic CMA samples. Does not read or write tenant branding.
 */

import { NextResponse } from "next/server";
import { requireAgentContextForRequest } from "@/lib/agent";
import { renderHtmlToPdf } from "@/lib/cma/browser-rendering-pdf";
import { renderCmaPrintHtml } from "@/lib/cma/print-html";
import {
  buildSamplePresentation,
  isSampleThemeId,
} from "@/lib/cma/sample-report";
import { isIsolatedCmaStagingRuntime } from "@/lib/staging/isolation";

export const runtime = "nodejs";
export const maxDuration = 60;

export async function GET(request: Request) {
  if (!isIsolatedCmaStagingRuntime()) {
    return NextResponse.json({ error: "Not found" }, { status: 404 });
  }
  const agent = await requireAgentContextForRequest(request);
  if (!agent?.workspaceId) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const theme = new URL(request.url).searchParams.get("theme") ?? "";
  if (!isSampleThemeId(theme)) {
    return NextResponse.json({ error: "Unknown sample theme" }, { status: 400 });
  }
  const illustrated = new URL(request.url).searchParams.get("photos") === "1";
  const html = renderCmaPrintHtml(
    buildSamplePresentation(theme, { illustrated }),
  );
  const rendered = await renderHtmlToPdf(html);
  if (!rendered.ok) {
    return NextResponse.json(
      { ok: false, message: "PDF rendering failed" },
      { status: 502 },
    );
  }
  const body = new Uint8Array(rendered.bytes.byteLength);
  body.set(rendered.bytes);
  return new NextResponse(body, {
    status: 200,
    headers: {
      "Content-Type": "application/pdf",
      "Content-Length": String(body.byteLength),
      "Content-Disposition": `attachment; filename="HouzzatPRO-CMA-Universal-${theme}.pdf"`,
      "Cache-Control": "no-store",
    },
  });
}
