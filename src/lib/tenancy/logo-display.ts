import sharp from "sharp";
import { isSignaturePortalWordmark } from "@/lib/tenancy/templates/signature-portal-logo";

/** Vertical empty space, as a fraction of the canvas, that is worth removing. */
const EXCESS_VERTICAL_MARGIN = 0.2;

export type LogoDisplayResult =
  | { kind: "original" }
  | { kind: "trimmed"; png: Buffer };

/**
 * Build a display PNG when a wide logo's transparent canvas would stretch
 * the header. The source bytes are not modified. Square marks are returned
 * unchanged so the monogram treatment stays as uploaded.
 */
export async function renderLogoDisplayPng(source: Buffer): Promise<LogoDisplayResult> {
  try {
    const meta = await sharp(source, { failOn: "none" }).metadata();
    const width = meta.width ?? 0;
    const height = meta.height ?? 0;
    if (!isSignaturePortalWordmark(width, height)) return { kind: "original" };

    const trimmed = await sharp(source, { failOn: "none" })
      .ensureAlpha()
      .trim({ threshold: 1 })
      .png()
      .toBuffer({ resolveWithObject: true });
    const inkWidth = trimmed.info.width ?? 0;
    const inkHeight = trimmed.info.height ?? 0;
    if (inkWidth < 1 || inkHeight < 1) return { kind: "original" };
    const excess = (height - inkHeight) / height;
    if (excess < EXCESS_VERTICAL_MARGIN) return { kind: "original" };

    const pad = Math.max(2, Math.round(inkHeight * 0.04));
    const png = await sharp(trimmed.data)
      .extend({
        top: pad,
        bottom: pad,
        left: pad,
        right: pad,
        background: { r: 0, g: 0, b: 0, alpha: 0 },
      })
      .png()
      .toBuffer();
    return { kind: "trimmed", png };
  } catch {
    return { kind: "original" };
  }
}
