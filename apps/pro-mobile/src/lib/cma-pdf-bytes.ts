const PDF_BASE64 =
  "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";

/**
 * Encode PDF bytes without spreading them into String.fromCharCode.
 * A 32,768-argument spread overflows Hermes and drops the file on both
 * Android and iOS after the server has already returned a PDF.
 */
export function arrayBufferToBase64(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer);
  let out = "";
  for (let index = 0; index < bytes.length; index += 3) {
    const a = bytes[index] ?? 0;
    const hasB = index + 1 < bytes.length;
    const hasC = index + 2 < bytes.length;
    const b = hasB ? bytes[index + 1] ?? 0 : 0;
    const c = hasC ? bytes[index + 2] ?? 0 : 0;
    const bitmap = (a << 16) | (b << 8) | c;
    out += PDF_BASE64[(bitmap >> 18) & 63] ?? "";
    out += PDF_BASE64[(bitmap >> 12) & 63] ?? "";
    out += hasB ? (PDF_BASE64[(bitmap >> 6) & 63] ?? "") : "=";
    out += hasC ? (PDF_BASE64[bitmap & 63] ?? "") : "=";
  }
  return out;
}
