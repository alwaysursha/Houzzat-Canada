import type { NextConfig } from "next";
import { initOpenNextCloudflareForDev } from "@opennextjs/cloudflare";
import { resolveNextDistDir } from "./src/lib/next/high-octane-staging-dist-dir";

/**
 * OpenNext Cloudflare wrangler/miniflare wiring for `next dev` only.
 * Skip Vercel and any production `next build` (including the inner Next
 * compile used by `opennextjs-cloudflare build` / `pnpm deploy:cf`).
 * Vercel sets VERCEL=1; `next build` sets NODE_ENV=production.
 */
function shouldInitOpenNextCloudflareForDev() {
  if (process.env.VERCEL) return false;
  if (process.env.NODE_ENV === "production") return false;
  return true;
}

function resolveHouzzatBuildId(): string {
  const fromEnv = process.env.NEXT_PUBLIC_HOUZZAT_BUILD?.trim();
  if (fromEnv) return fromEnv;
  const sha = process.env.GITHUB_SHA?.trim();
  if (sha) {
    const run = process.env.GITHUB_RUN_ID?.trim();
    return run ? `${sha.slice(0, 12)}-${run}` : sha.slice(0, 12);
  }
  if (process.env.NODE_ENV === "production") {
    return `b${Date.now().toString(36)}`;
  }
  return "dev";
}

const houzzatBuildId = resolveHouzzatBuildId();

const nextConfig: NextConfig = {
  distDir: resolveNextDistDir(),
  // Local tenant browsing uses http://houzzat.com:<dev port>. Next blocks
  // the dev HMR/debug socket unless that host is allowlisted.
  allowedDevOrigins: ["houzzat.com"],
  // Hide the Next.js "N" route indicator in local screenshots. Dev-only;
  // production builds never render this overlay. Errors still surface.
  devIndicators: false,
  generateBuildId: async () => houzzatBuildId,
  env: {
    NEXT_PUBLIC_HOUZZAT_BUILD: houzzatBuildId,
    // Client hard-sign-out uses Auth.js signOut on Vercel only (never on CF Workers).
    NEXT_PUBLIC_IS_VERCEL: process.env.VERCEL ? "1" : "",
  },
  serverExternalPackages: [
    "@prisma/client",
    ".prisma/client",
    "@prisma/adapter-neon",
    "@neondatabase/serverless",
    "sharp",
  ],
  experimental: {
    optimizePackageImports: ["lucide-react"],
    // Vercel default build machines are 8 GB. Webpack OOM shows up as
    // SIGKILL on the Next build worker, not a TypeScript/compile error.
    webpackMemoryOptimizations: true,
    ...(process.env.VERCEL
      ? { cpus: 1, webpackBuildWorker: false }
      : {}),
  },
  images: {
    remotePatterns: [
      { protocol: "https", hostname: "images.unsplash.com" },
      // AMPRE / PropTx listing photos (CDN hosts vary by board feed)
      { protocol: "https", hostname: "**.cloudfront.net" },
      { protocol: "https", hostname: "**.amazonaws.com" },
      { protocol: "https", hostname: "**.ampre.ca" },
      { protocol: "https", hostname: "trreb-image.ampre.ca" },
      { protocol: "https", hostname: "**.ampre.us" },
      { protocol: "https", hostname: "**.realtor.ca" },
      { protocol: "https", hostname: "**.trlreb.ca" },
      { protocol: "https", hostname: "**.trreb.ca" },
      { protocol: "https", hostname: "**.photos.listhub.net" },
      { protocol: "https", hostname: "**.listhub.net" },
      { protocol: "https", hostname: "cdn.photos.axl.realtor" },
      { protocol: "https", hostname: "**.axl.realtor" },
    ],
  },
  outputFileTracingIncludes: {
    "/api/agent/cma/studio/sample-pdf": ["./src/lib/cma/sample-photos/**/*"],
  },
  async redirects() {
    return [
      {
        source: "/viewing-day",
        destination: "/route-planner",
        permanent: true,
      },
      {
        source: "/viewing-day/:path*",
        destination: "/route-planner/:path*",
        permanent: true,
      },
      {
        source: "/account/viewing-day",
        destination: "/route-planner",
        permanent: true,
      },
      {
        source: "/api/viewing-day",
        destination: "/api/route-planner",
        permanent: false,
      },
      {
        source: "/api/viewing-day/:path*",
        destination: "/api/route-planner/:path*",
        permanent: false,
      },
    ];
  },
};

export default nextConfig;

if (shouldInitOpenNextCloudflareForDev()) {
  initOpenNextCloudflareForDev({ remoteBindings: true });
}
