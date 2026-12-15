/**
 * One-page staging check of the existing Browser Rendering PDF client.
 * Refuses every runtime that is not the isolated CMA staging branch.
 */

import { NextResponse } from "next/server";
import { requireAgentContextForRequest } from "@/lib/agent";
import { renderHtmlToPdf } from "@/lib/cma/browser-rendering-pdf";
import { isIsolatedCmaStagingRuntime } from "@/lib/staging/isolation";

export const runtime = "nodejs";
export const maxDuration = 60;

const SMOKE_LINE = "HouzzatPRO staging PDF smoke";

export async function POST(request: Request) {
  if (!isIsolatedCmaStagingRuntime()) {
    return NextResponse.json({ error: "Not found" }, { status: 404 });
  }
  const agent = await requireAgentContextForRequest(request);
  if (!agent?.workspaceId) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const rendered = await renderHtmlToPdf(
    `<!doctype html><html><head><meta charset="utf-8"><title>${SMOKE_LINE}</title></head><body><h1>${SMOKE_LINE}</h1><p>Synthetic one-page check.</p></body></html>`,
  );
  if (!rendered.ok) {
    return NextResponse.json(
      {
        ok: false,
        code: rendered.code,
        message: rendered.message,
        ...(rendered.httpStatus != null ? { httpStatus: rendered.httpStatus } : {}),
        ...(rendered.cfCode != null ? { cfCode: rendered.cfCode } : {}),
      },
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
      "Cache-Control": "no-store",
    },
  });
}
