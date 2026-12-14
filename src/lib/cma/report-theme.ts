/**
 * Report colours come from the tenant brand. Charcoal and white are the
 * fallback. Text colours are darkened until they stay readable on white.
 */

const CHARCOAL = "#1c1917";
const WHITE = "#ffffff";

export type ReportPalette = {
  ink: string;
  muted: string;
  line: string;
  paper: string;
  accent: string;
  tint: string;
  secondary: string;
};

function normalizeHex(value: string | null | undefined): string | null {
  const raw = value?.trim() ?? "";
  const match = raw.match(/^#?([0-9a-fA-F]{6})$/);
  if (!match) return null;
  return `#${match[1]!.toLowerCase()}`;
}

function channels(hex: string): [number, number, number] {
  return [
    Number.parseInt(hex.slice(1, 3), 16),
    Number.parseInt(hex.slice(3, 5), 16),
    Number.parseInt(hex.slice(5, 7), 16),
  ];
}

function luminance(hex: string): number {
  const [r, g, b] = channels(hex).map((channel) => {
    const value = channel / 255;
    return value <= 0.03928 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r! + 0.7152 * g! + 0.0722 * b!;
}

function contrastOnWhite(hex: string): number {
  return (1.05) / (luminance(hex) + 0.05);
}

function mix(hex: string, toward: string, amount: number): string {
  const [r, g, b] = channels(hex);
  const [tr, tg, tb] = channels(toward);
  const channel = (from: number, to: number) =>
    Math.round(from + (to - from) * amount)
      .toString(16)
      .padStart(2, "0");
  return `#${channel(r, tr)}${channel(g, tg)}${channel(b, tb)}`;
}

function readableOnWhite(hex: string): string {
  let current = hex;
  for (let step = 0; step < 8; step += 1) {
    if (contrastOnWhite(current) >= 4.5) return current;
    current = mix(current, "#000000", 0.18);
  }
  return contrastOnWhite(current) >= 4.5 ? current : CHARCOAL;
}

export function reportPalette(
  primary: string | null | undefined,
  secondary: string | null | undefined,
): ReportPalette {
  const brand = normalizeHex(primary) ?? CHARCOAL;
  const support = normalizeHex(secondary) ?? brand;
  return {
    ink: CHARCOAL,
    muted: "#57534e",
    line: "#e7e5e4",
    paper: WHITE,
    accent: readableOnWhite(brand),
    tint: mix(brand, WHITE, 0.93),
    secondary: readableOnWhite(support),
  };
}
