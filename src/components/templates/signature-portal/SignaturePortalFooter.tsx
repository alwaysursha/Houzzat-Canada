import Link from "next/link";
import { MlsDisclaimer } from "@/components/compliance/MlsDisclaimer";
import { SignaturePortalBrandLockup } from "@/components/templates/signature-portal/SignaturePortalBrandLockup";
import type { SignaturePortalView } from "@/lib/tenancy/templates/resolve-signature-portal-view";
import { signaturePortalLogoDisplaySrc } from "@/lib/tenancy/templates/signature-portal-logo";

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

export function SignaturePortalFooter({ view }: { view: SignaturePortalView }) {
  const contact = [view.phone, view.email].filter(Boolean).join(" · ");

  return (
    <footer className="bg-[#142B42] text-white">
      <div className="mx-auto grid max-w-[1600px] gap-8 px-4 py-10 sm:px-6 lg:grid-cols-[1.2fr_1fr] lg:px-8">
        <div>
          <SignaturePortalBrandLockup
            name={view.name}
            logoUrl={view.logoUrl}
            displaySrc={signaturePortalLogoDisplaySrc(view.logoUrl, view.brandingVersion)}
            variant="footer"
          />
          {view.title ? (
            <p className="mt-2 text-sm text-white/75">{view.title}</p>
          ) : null}
          {view.brokerageName ? (
            <p className="mt-1 text-sm text-white/75">{view.brokerageName}</p>
          ) : null}
          {view.brokerage.address ? (
            <p className="mt-1 text-sm text-white/60">{view.brokerage.address}</p>
          ) : null}
          {contact ? <p className="mt-3 text-sm text-white/80">{contact}</p> : null}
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
          <MlsDisclaimer className="text-white/55 [&_summary]:text-white/70" />
        </div>
      </div>
    </footer>
  );
}
