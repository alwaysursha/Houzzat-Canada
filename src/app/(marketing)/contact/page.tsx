import type { Metadata } from "next";
import { createPublicRoute } from "@/components/platform/public/site/create-public-route";
import { RoyalCollectionContactPage } from "@/components/templates/royal-collection-one/RoyalCollectionPages";
import { SignaturePortalBrokerageMark } from "@/components/templates/signature-portal/SignaturePortalBrokerageMark";
import { buildMarketingPageMetadata } from "@/lib/tenancy/marketing-page-metadata";
import { formatPhoneDisplay } from "@/lib/phone/format";
import { resolveMarketingPresentationBrand } from "@/lib/tenancy/resolve-marketing-tenancy";
import {
  isRoyalCollectionOneTemplateId,
  isSignaturePortalTemplateId,
} from "@/lib/tenancy/templates";
import { resolveRoyalCollectionView } from "@/lib/tenancy/templates/resolve-royal-collection-view";
import {
  resolveSignaturePortalView,
  type SignaturePortalView,
} from "@/lib/tenancy/templates/resolve-signature-portal-view";

const route = createPublicRoute("/contact");

export const dynamic = "force-dynamic";

export async function generateMetadata(): Promise<Metadata> {
  const brand = await resolveMarketingPresentationBrand();
  if (brand && isSignaturePortalTemplateId(brand.templateId)) {
    const view = resolveSignaturePortalView(brand);
    const name = view.name || brand.displayName;
    return buildMarketingPageMetadata({
      title: `Contact ${name}`,
      description: `Contact ${name}.`,
      path: "/contact",
    });
  }
  if (brand && isRoyalCollectionOneTemplateId(brand.templateId)) {
    return buildMarketingPageMetadata({
      title: "Contact",
      description: `Contact ${brand.displayName}.`,
      path: "/contact",
    });
  }
  return route.generateMetadata();
}

export default async function ContactPage() {
  const brand = await resolveMarketingPresentationBrand();
  if (brand && isSignaturePortalTemplateId(brand.templateId)) {
    return <SignaturePortalContact view={resolveSignaturePortalView(brand)} />;
  }
  if (brand && isRoyalCollectionOneTemplateId(brand.templateId)) {
    return <RoyalCollectionContactPage view={resolveRoyalCollectionView(brand)} />;
  }
  return route.Page();
}

function SignaturePortalContact({ view }: { view: SignaturePortalView }) {
  const name = view.name.trim();
  const phone = view.phone?.trim() || null;
  const phoneLabel = phone ? formatPhoneDisplay(phone) || phone : null;
  const digits = phone ? phone.replace(/[^\d+]/g, "") : "";
  const phoneHref = digits ? `tel:${digits}` : null;

  return (
    <article className="bg-[#F7F5F2] text-[#101B2D]">
      <div className="mx-auto flex max-w-[1600px] flex-col gap-4 px-4 py-10 sm:px-6 sm:py-14 lg:px-8">
        <h1 className="font-[family-name:var(--sp-font-head)] text-3xl font-semibold tracking-tight">
          Contact
        </h1>
        {name ? <p className="text-lg text-[#142B42]">{name}</p> : null}
        {view.title ? <p className="text-sm text-[#5D6873]">{view.title}</p> : null}
        <SignaturePortalBrokerageMark
          logoUrl={view.brokerage.logoUrl}
          name={view.brokerageName}
          surface="about"
        />
        {phoneLabel ? (
          phoneHref ? (
            <a href={phoneHref} className="text-sm text-[#142B42] underline-offset-2 hover:underline">
              {phoneLabel}
            </a>
          ) : (
            <p className="text-sm text-[#142B42]">{phoneLabel}</p>
          )
        ) : null}
      </div>
    </article>
  );
}
