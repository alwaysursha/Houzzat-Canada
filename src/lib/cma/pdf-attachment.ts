/**
 * Optional CMA PDF attachment.
 * Link-only delivery never calls the renderer.
 * A requested PDF that the renderer cannot produce does not send unless
 * the agent explicitly chose link-only fallback.
 */

export type PdfAttachmentPlan =
  | { attachment: "link-only" }
  | { attachment: "pdf"; filename: string; bytes: Uint8Array }
  | { attachment: "unavailable"; code: string };

export async function planCmaPdfAttachment(input: {
  attachPdf: boolean;
  render: () => Promise<
    | { ok: true; filename: string; bytes: Uint8Array }
    | { ok: false; code: string }
  >;
}): Promise<PdfAttachmentPlan> {
  if (!input.attachPdf) return { attachment: "link-only" };
  const rendered = await input.render();
  if (!rendered.ok) return { attachment: "unavailable", code: rendered.code };
  const header = new TextDecoder().decode(rendered.bytes.subarray(0, 5));
  if (header !== "%PDF-") return { attachment: "unavailable", code: "INVALID_PDF" };
  return {
    attachment: "pdf",
    filename: rendered.filename,
    bytes: rendered.bytes,
  };
}

export function emailDeliveryDecision(
  plan: PdfAttachmentPlan,
  pdfFallback: unknown,
):
  | { send: true }
  | { send: false; error: string; code: string } {
  if (plan.attachment === "unavailable" && pdfFallback !== "link") {
    return {
      send: false,
      error: "The PDF attachment could not be generated.",
      code: plan.code,
    };
  }
  return { send: true };
}
