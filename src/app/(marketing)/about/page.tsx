import type { Metadata } from "next";
import { RoyalCollectionAboutPage } from "@/components/templates/royal-collection-one/RoyalCollectionPages";
import { SignaturePortalAbout } from "@/components/templates/signature-portal/SignaturePortalAbout";
import { buildMarketingPageMetadata } from "@/lib/tenancy/marketing-page-metadata";
import { resolveMarketingPresentationBrand } from "@/lib/tenancy/resolve-marketing-tenancy";
import { isSignaturePortalTemplateId } from "@/lib/tenancy/templates";
import { requireRoyalCollectionPage } from "@/lib/tenancy/templates/require-royal-collection-page";
import { resolveSignaturePortalView } from "@/lib/tenancy/templates/resolve-signature-portal-view";

export async function generateMetadata(): Promise<Metadata> {
  const brand = await resolveMarketingPresentationBrand();
  if (brand && isSignaturePortalTemplateId(brand.templateId)) {
    const view = resolveSignaturePortalView(brand);
    const name = view.name || brand.displayName;
    return buildMarketingPageMetadata({
      title: `About ${name}`,
      description: view.brokerageName ? `${name}, ${view.brokerageName}.` : `About ${name}.`,
      path: "/about",
    });
  }
  const royal = await requireRoyalCollectionPage();
  const name = royal.view.agentName || royal.brand.displayName;
  return buildMarketingPageMetadata({
    title: `About ${name}`,
    description: `${name} at ${royal.brand.displayName}.`,
    path: "/about",
  });
}

export default async function AboutPage() {
  const brand = await resolveMarketingPresentationBrand();
  if (brand && isSignaturePortalTemplateId(brand.templateId)) {
    return <SignaturePortalAbout view={resolveSignaturePortalView(brand)} />;
  }
  const { view } = await requireRoyalCollectionPage();
  return <RoyalCollectionAboutPage view={view} />;
}
