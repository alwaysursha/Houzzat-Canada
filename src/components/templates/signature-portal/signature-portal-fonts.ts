import localFont from "next/font/local";

const manrope = localFont({
  src: [
    {
      path: "../../../lib/cma/fonts/manrope-400.woff2",
      weight: "400",
      style: "normal",
    },
    {
      path: "../../../lib/cma/fonts/manrope-500.woff2",
      weight: "500",
      style: "normal",
    },
    {
      path: "../../../lib/cma/fonts/manrope-600.woff2",
      weight: "600",
      style: "normal",
    },
  ],
  variable: "--sp-font-head",
  display: "swap",
});

const inter = localFont({
  src: [
    {
      path: "../../../lib/cma/fonts/inter-400.woff2",
      weight: "400",
      style: "normal",
    },
    {
      path: "../../../lib/cma/fonts/inter-500.woff2",
      weight: "500",
      style: "normal",
    },
    {
      path: "../../../lib/cma/fonts/inter-600.woff2",
      weight: "600",
      style: "normal",
    },
  ],
  variable: "--sp-font-body",
  display: "swap",
});

export const signaturePortalFonts = `${manrope.variable} ${inter.variable} ${manrope.className}`;
