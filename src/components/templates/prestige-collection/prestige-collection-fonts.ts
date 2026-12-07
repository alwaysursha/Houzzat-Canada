import localFont from "next/font/local";

/**
 * OFL faces used by Prestige Collection. Files are vendored so preview builds
 * do not download font URLs. Archivo, Instrument Serif, DM Mono, and Alex Brush
 * are SIL Open Font License.
 */
const sans = localFont({
  src: [
    { path: "./fonts/archivo-400.woff2", weight: "400", style: "normal" },
    { path: "./fonts/archivo-500.woff2", weight: "500", style: "normal" },
    { path: "./fonts/archivo-600.woff2", weight: "600", style: "normal" },
  ],
  variable: "--font-pc-sans",
  display: "swap",
  adjustFontFallback: "Arial",
});

const serif = localFont({
  src: [
    { path: "./fonts/instrument-serif-latin.woff2", weight: "400", style: "normal" },
    {
      path: "./fonts/instrument-serif-italic-latin.woff2",
      weight: "400",
      style: "italic",
    },
  ],
  variable: "--font-pc-serif",
  display: "swap",
  adjustFontFallback: "Times New Roman",
});

const mono = localFont({
  src: "./fonts/dm-mono-latin.woff2",
  weight: "400",
  style: "normal",
  variable: "--font-pc-mono",
  display: "swap",
  adjustFontFallback: false,
});

const script = localFont({
  src: "./fonts/alex-brush-latin.woff2",
  weight: "400",
  style: "normal",
  variable: "--font-pc-script",
  display: "swap",
  adjustFontFallback: false,
});

export const prestigeCollectionFonts = `${sans.variable} ${serif.variable} ${mono.variable} ${script.variable}`;
