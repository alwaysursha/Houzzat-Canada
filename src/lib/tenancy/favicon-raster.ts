import sharp from "sharp";

/** Browser tab, bookmark, and shortcut icons keep the source transparency. */
export const BROWSER_FAVICON_SIZES = [16, 32, 48] as const;

/** Apple touch icons need an opaque canvas. The mark is centered, not stretched. */
export const APPLE_TOUCH_ICON_SIZE = 180;

/**
 * Larger icons for a workspace that already publishes a web app manifest.
 * This app does not add a manifest; the sizes are available when one exists.
 */
export const WEB_APP_ICON_SIZES = [192, 512] as const;

export const FAVICON_RASTER_SIZES = [
  ...BROWSER_FAVICON_SIZES,
  APPLE_TOUCH_ICON_SIZE,
  ...WEB_APP_ICON_SIZES,
] as const;

export type FaviconRasterSize = (typeof FAVICON_RASTER_SIZES)[number];

const OPAQUE_INNER_RATIO = 0.82;

export function isFaviconRasterSize(value: number): value is FaviconRasterSize {
  return (FAVICON_RASTER_SIZES as readonly number[]).includes(value);
}

/** Unknown or missing sizes fall back to the standard browser shortcut icon. */
export function parseFaviconRasterSize(raw: string | null): FaviconRasterSize {
  const parsed = Number(raw);
  if (isFaviconRasterSize(parsed)) return parsed;
  return 32;
}

export function faviconRasterUsesTransparency(size: FaviconRasterSize): boolean {
  switch (size) {
    case 16:
    case 32:
    case 48:
      return true;
    case 180:
    case 192:
    case 512:
      return false;
    default: {
      const unreachable: never = size;
      return unreachable;
    }
  }
}

/**
 * Draw the uploaded favicon at a platform size.
 * Contain fit only — the monogram is never cropped or stretched.
 * Browser sizes stay transparent. Apple and large icons sit on white.
 */
export async function renderWorkspaceFaviconPng(
  source: Buffer,
  size: FaviconRasterSize,
): Promise<Buffer | null> {
  try {
    const image = sharp(source, { failOn: "none" }).ensureAlpha();
    const meta = await image.metadata();
    if (!meta.width || !meta.height) return null;

    if (faviconRasterUsesTransparency(size)) {
      return image
        .resize(size, size, {
          fit: "contain",
          background: { r: 0, g: 0, b: 0, alpha: 0 },
        })
        .png()
        .toBuffer();
    }

    const inner = Math.max(1, Math.round(size * OPAQUE_INNER_RATIO));
    const mark = await image
      .resize(inner, inner, {
        fit: "contain",
        background: { r: 0, g: 0, b: 0, alpha: 0 },
      })
      .png()
      .toBuffer();

    return sharp({
      create: {
        width: size,
        height: size,
        channels: 4,
        background: { r: 255, g: 255, b: 255, alpha: 1 },
      },
    })
      .composite([{ input: mark, gravity: "centre" }])
      .png()
      .toBuffer();
  } catch {
    return null;
  }
}
