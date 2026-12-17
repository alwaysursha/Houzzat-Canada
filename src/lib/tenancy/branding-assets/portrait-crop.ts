/**
 * Portrait framing shared with the Agent Mobile App crop.
 * ProfilePhotoModule.cropPortrait: the circle's diameter becomes the 1200px
 * width, and its center becomes the center of the 1600px-tall JPEG.
 * A circle as wide as the source keeps a 4:5 photograph, including a
 * signature along the bottom, inside that frame.
 */

export const PORTRAIT_OUTPUT_WIDTH = 1200;
export const PORTRAIT_OUTPUT_HEIGHT = 1600;

type CanonicalCircleCrop = {
  focusX: number;
  focusY: number;
  headroom: number;
  topPadFraction: number;
};

/**
 * The confirmed circle is the centre square of the 4:5 portrait.
 * Email, chat, and contact cards must reuse that square. They must not
 * crop the portrait again from the top.
 */
export function canonicalPortraitCircleCrop(): CanonicalCircleCrop {
  return {
    focusX: 0.5,
    focusY: PORTRAIT_OUTPUT_HEIGHT / 2 / PORTRAIT_OUTPUT_WIDTH,
    headroom: 0,
    topPadFraction: 0,
  };
}
export const PORTRAIT_JPEG_QUALITY = 0.92;
export const PORTRAIT_STAGE_WIDTH = 300;
export const PORTRAIT_STAGE_HEIGHT = 400;
export const PORTRAIT_SOURCE_MAX_BYTES = 5 * 1024 * 1024;
export const PORTRAIT_ACCEPTED_TYPES = [
  "image/jpeg",
  "image/png",
  "image/webp",
] as const;

export type PortraitFocus = {
  /** Circle center as a fraction of the source image. */
  focusX: number;
  focusY: number;
  /** Circle diameter as a fraction of the source width. */
  focusW: number;
};

export type FittedImageBox = {
  left: number;
  top: number;
  drawnW: number;
  drawnH: number;
};

export type PortraitCircle = {
  cx: number;
  cy: number;
  d: number;
};

export type PortraitDestRect = {
  left: number;
  top: number;
  width: number;
  height: number;
};

function clamp(value: number, min: number, max: number) {
  return Math.min(max, Math.max(min, value));
}

export function fittedImageBox(
  naturalWidth: number,
  naturalHeight: number,
): FittedImageBox {
  const scale = Math.min(
    PORTRAIT_STAGE_WIDTH / naturalWidth,
    PORTRAIT_STAGE_HEIGHT / naturalHeight,
  );
  const drawnW = naturalWidth * scale;
  const drawnH = naturalHeight * scale;
  return {
    left: (PORTRAIT_STAGE_WIDTH - drawnW) / 2,
    top: (PORTRAIT_STAGE_HEIGHT - drawnH) / 2,
    drawnW,
    drawnH,
  };
}

export function clampPortraitCircle(
  box: FittedImageBox,
  cx: number,
  cy: number,
  diameter: number,
): PortraitCircle {
  const maxD = Math.min(box.drawnW, box.drawnH);
  const minD = Math.max(48, maxD * 0.28);
  const d = Math.min(maxD, Math.max(minD, diameter));
  const minX = box.left + d / 2;
  const maxX = box.left + box.drawnW - d / 2;
  const minY = box.top + d / 2;
  const maxY = box.top + box.drawnH - d / 2;
  return {
    d,
    cx: Math.min(maxX, Math.max(minX, cx)),
    cy: Math.min(maxY, Math.max(minY, cy)),
  };
}

export function initialPortraitCircle(box: FittedImageBox): PortraitCircle {
  return clampPortraitCircle(
    box,
    box.left + box.drawnW / 2,
    box.top + box.drawnH / 2,
    Math.min(box.drawnW, box.drawnH) * 0.62,
  );
}

export function portraitFocusFromCircle(
  box: FittedImageBox,
  circle: PortraitCircle,
): PortraitFocus {
  return {
    focusX: (circle.cx - box.left) / box.drawnW,
    focusY: (circle.cy - box.top) / box.drawnH,
    focusW: circle.d / box.drawnW,
  };
}

/** Destination rect for the full source bitmap on the 1200×1600 canvas. */
export function portraitDestRect(
  sourceWidth: number,
  sourceHeight: number,
  focus: PortraitFocus,
): PortraitDestRect {
  const cx = clamp(focus.focusX, 0, 1) * sourceWidth;
  const cy = clamp(focus.focusY, 0, 1) * sourceHeight;
  const diameter = clamp(focus.focusW, 0.08, 1.2) * sourceWidth;
  const scale = PORTRAIT_OUTPUT_WIDTH / diameter;
  return {
    left: PORTRAIT_OUTPUT_WIDTH / 2 - cx * scale,
    top: PORTRAIT_OUTPUT_HEIGHT / 2 - cy * scale,
    width: sourceWidth * scale,
    height: sourceHeight * scale,
  };
}
