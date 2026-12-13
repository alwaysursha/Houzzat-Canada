/**
 * Optional CMA PDF attachment.
 * Link-only delivery never calls the renderer.
 * A renderer failure does not block the branded link email.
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
