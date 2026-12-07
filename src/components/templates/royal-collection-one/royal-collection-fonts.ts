import localFont from "next/font/local";

/**
 * Same Royal Collection families, weights, and CSS variables as before.
 * The files are the latin variable faces Google Fonts serves for those
 * settings. Build hosts no longer download them, so Turbopack does not
 * have to parse an extensionless Google font URL.
 */
const serif = localFont({
  src: [
    {
      path: "./fonts/playfair-display-latin.woff2",
      weight: "400 600",
      style: "normal",
    },
    {
      path: "./fonts/playfair-display-italic-latin.woff2",
      weight: "400 600",
      style: "italic",
    },
  ],
  variable: "--font-rc-serif",
  display: "swap",
  adjustFontFallback: "Times New Roman",
});

const sans = localFont({
  src: "./fonts/dm-sans-latin.woff2",
  weight: "300 700",
  style: "normal",
  variable: "--font-rc-sans",
  display: "swap",
  adjustFontFallback: "Arial",
});

/** Soft serif for the street address. OFL, so the number and the street can share one face. */
const address = localFont({
  src: "./fonts/fraunces-latin.woff2",
  weight: "100 900",
  style: "normal",
  variable: "--font-rc-address",
  display: "swap",
  adjustFontFallback: "Times New Roman",
});

export const royalCollectionFonts = `${serif.variable} ${sans.variable} ${address.variable}`;
