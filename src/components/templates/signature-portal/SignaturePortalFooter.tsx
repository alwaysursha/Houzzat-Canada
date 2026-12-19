import Link from "next/link";
import { MlsDisclaimer } from "@/components/compliance/MlsDisclaimer";
import { SignaturePortalBrandLockup } from "@/components/templates/signature-portal/SignaturePortalBrandLockup";
import { SignaturePortalBrokerageMark } from "@/components/templates/signature-portal/SignaturePortalBrokerageMark";
import { SignaturePortalFooterIdentity } from "@/components/templates/signature-portal/SignaturePortalFooterIdentity";
import { formatPhoneDisplay } from "@/lib/phone/format";
import {
  HOUZZATPRO_PLATFORM_URL,
  POWERED_BY_HOUZZATPRO_LABEL,
} from "@/lib/tenancy/platform-footer";
import { cn } from "@/lib/utils";
import type { SignaturePortalView } from "@/lib/tenancy/templates/resolve-signature-portal-view";
import {
  signaturePortalLogoDisplaySrc,
  signaturePortalWordmarkOnDarkSrc,
} from "@/lib/tenancy/templates/signature-portal-logo";

const LINKS = [
  { label: "Buy", href: "/search?transactionType=SALE&status=ACTIVE" },
  { label: "Lease", href: "/search?transactionType=LEASE" },
  { label: "Sold", href: "/search?status=SOLD" },
  { label: "Market Insights", href: "/areas" },
  { label: "About", href: "/about" },
  { label: "Contact", href: "/contact" },
  { label: "Privacy", href: "/privacy" },
  { label: "Terms", href: "/terms" },
] as const;

function telHref(phone: string): string | null {
  const digits = phone.replace(/[^\d+]/g, "");
  return digits ? `tel:${digits}` : null;
}

export function SignaturePortalFooter({
  view,
  mobileClearance = false,
}: {
  view: SignaturePortalView;
  /** Listing pages: navy fills the space under the fixed action cluster and mobile menu. */
  mobileClearance?: boolean;
}) {
  const name = view.name.trim();
  const phone = view.phone?.trim() || null;
  const phoneLabel = phone ? formatPhoneDisplay(phone) || phone : null;
  const phoneHref = phone ? telHref(phone) : null;
  const brokerageName = view.brokerageName?.trim() || null;
  const darkWordmark = signaturePortalWordmarkOnDarkSrc(view.workspaceSlug);
  const addressLines = (view.brokerage.address ?? "")
    .split("\n")
    .map((line) => line.trim())
    .filter(Boolean);

  return (
    <footer
      className={cn(
        "bg-[#142B42] text-white",
        mobileClearance &&
          "max-md:pb-[calc(var(--mobile-bottom-nav,0px)+4.5rem+var(--listing-action-pad-bottom,0px))]",
      )}
    >
      <div className="mx-auto grid max-w-[1600px] gap-8 px-4 py-10 sm:px-6 lg:grid-cols-[1.2fr_1fr] lg:px-8">
        <div className="flex flex-col items-start gap-2">
          {darkWordmark ? (
            <SignaturePortalFooterIdentity
              name={name}
              title={view.title}
              phoneLabel={phoneLabel}
              phoneHref={phoneHref}
              brokerageName={brokerageName}
              brokerageLogoUrl={view.brokerage.logoUrl}
            />
          ) : (
            <>
              {view.logoUrl ? (
                <SignaturePortalBrandLockup
                  name={view.name}
                  logoUrl={view.logoUrl}
                  displaySrc={signaturePortalLogoDisplaySrc(view.logoUrl, view.brandingVersion)}
                  variant="footer"
                  showName={false}
                  framed
                />
              ) : null}
              {name && !darkWordmark ? (
                <p className="font-[family-name:var(--sp-font-head)] text-sm font-semibold uppercase tracking-[0.22em]">
                  {name}
                </p>
              ) : null}
              {view.title ? (
                <p className="text-sm leading-snug text-white/75">{view.title}</p>
              ) : null}
              <SignaturePortalBrokerageMark
                logoUrl={view.brokerage.logoUrl}
                name={brokerageName}
                surface="footer"
              />
              {addressLines.map((line) => (
                <p key={line} className="text-sm text-white/60">
                  {line}
                </p>
              ))}
              {phoneLabel ? (
                phoneHref ? (
                  <a href={phoneHref} className="text-sm text-white/80 hover:text-white">
                    {phoneLabel}
                  </a>
                ) : (
                  <p className="text-sm text-white/80">{phoneLabel}</p>
                )
              ) : null}
            </>
          )}
        </div>
        <nav aria-label="Footer" className="flex flex-wrap content-start gap-x-5 gap-y-2">
          {LINKS.map((item) => (
            <Link key={item.href} href={item.href} className="text-sm text-white/80 hover:text-white">
              {item.label}
            </Link>
          ))}
        </nav>
      </div>
      <div className="border-t border-white/10">
        <div className="mx-auto max-w-[1600px] px-4 py-4 sm:px-6 lg:px-8">
          {view.footerLegalText ? (
            <p className="mb-3 text-xs leading-relaxed text-white/55">{view.footerLegalText}</p>
          ) : null}
          <MlsDisclaimer className="rounded-none border-0 bg-transparent px-0 py-0 text-[#F7F5F2]/80 shadow-none" />
          <p className="mt-3 text-xs leading-snug text-[#F7F5F2]/75">
            <a
              href={HOUZZATPRO_PLATFORM_URL}
              className="underline-offset-2 hover:underline"
              rel="noopener noreferrer"
            >
              {POWERED_BY_HOUZZATPRO_LABEL}
            </a>
          </p>
        </div>
      </div>
    </footer>
  );
}
