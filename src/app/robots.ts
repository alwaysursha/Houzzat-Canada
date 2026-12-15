import type { MetadataRoute } from "next";
import { headers } from "next/headers";
import { SITE_URL } from "@/lib/constants";
import { resolveMarketingCanonicalOrigin } from "@/lib/tenancy/marketing-page-metadata";
import { publicSitemapChunkCount } from "@/app/sitemap";
import { isCmaStagingHostname, isIsolatedCmaStagingRuntime } from "@/lib/staging/isolation";

export default async function robots(): Promise<MetadataRoute.Robots> {
  const host = (await headers()).get("host");
  if (isCmaStagingHostname(host) || isIsolatedCmaStagingRuntime()) {
    return {
      rules: { userAgent: "*", disallow: "/" },
    };
  }
  const canonicalOrigin = await resolveMarketingCanonicalOrigin();
  const siteUrl = (canonicalOrigin ?? SITE_URL).replace(/\/$/, "");
  const chunks = await publicSitemapChunkCount();

  return {
    rules: {
      userAgent: "*",
      allow: "/",
      disallow: [
        "/admin/",
        "/agent/",
        "/account/",
        "/api/",
        "/owner/",
        "/share/",
        "/cma/",
        "/partners/portal/",
        "/route-planner/share/",
        "/viewings/share/",
        "/r/",
        "/coming-soon",
        "/home-preview",
      ],
    },
    sitemap: Array.from(
      { length: chunks },
      (_, id) => `${siteUrl}/sitemap/${id}.xml`,
    ),
  };
}
