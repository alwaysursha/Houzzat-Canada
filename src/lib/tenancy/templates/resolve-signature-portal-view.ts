/**
 * Signature Portal content from the live workspace.
 * Never substitutes another tenant's name, brokerage, or contact details.
 */
import type { MarketingPresentationBrand } from "@/lib/tenancy/marketing-presentation-brand";
import type { PublicBrokerageIdentity } from "@/lib/tenancy/professional-identity";

export type SignaturePortalView = {
  name: string;
  title: string | null;
  tagline: string | null;
  brokerageName: string | null;
  phone: string | null;
  email: string | null;
  logoUrl: string | null;
  workspaceSlug: string;
  brandingVersion: number;
  photoUrl: string | null;
  bio: string | null;
  markets: string[];
  brokerage: PublicBrokerageIdentity;
  footerLegalText: string | null;
};

export function resolveSignaturePortalView(
  brand: MarketingPresentationBrand,
): SignaturePortalView {
  const professional = brand.professionalIdentity;
  const name =
    professional.agent.name?.trim() ||
    brand.agent?.name?.trim() ||
    brand.displayName;
  const markets = [
    ...(brand.agent?.markets ?? []),
  ].map((market) => market.trim()).filter(Boolean);

  const brokerage: PublicBrokerageIdentity = {
    name: professional.brokerage.name ?? brand.agent?.brokerageName ?? null,
    address: professional.brokerage.address,
    phone: professional.brokerage.phone,
    fax: professional.brokerage.fax,
    logoUrl: professional.brokerage.logoUrl ?? brand.brokerageLogoUrl ?? null,
  };

  return {
    name,
    title: professional.agent.designation ?? brand.agent?.title ?? null,
    tagline: brand.tagline?.trim() || null,
    brokerageName: brokerage.name,
    phone:
      professional.agent.cellPhone ??
      brand.agent?.phone ??
      brand.contact.phone ??
      null,
    email: brand.agent?.email ?? brand.contact.email ?? null,
    logoUrl: brand.logoUrl,
    workspaceSlug: brand.workspaceSlug,
    brandingVersion: brand.version,
    photoUrl: professional.agent.photoUrl,
    bio: brand.agent?.bio?.trim() || null,
    markets: [...new Set(markets)].slice(0, 6),
    brokerage,
    footerLegalText: brand.footerLegalText,
  };
}
