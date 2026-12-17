import Link from "next/link";
import { MlsDisclaimer } from "@/components/compliance/MlsDisclaimer";
import { SignaturePortalBrandLockup } from "@/components/templates/signature-portal/SignaturePortalBrandLockup";
import { SignaturePortalBrokerageMark } from "@/components/templates/signature-portal/SignaturePortalBrokerageMark";
import {
  SIGNATURE_PORTAL_DARK_WORDMARK_TEXT_ORIGIN,
  SignaturePortalDarkWordmark,
} from "@/components/templates/signature-portal/SignaturePortalDarkWordmark";
import { formatPhoneDisplay } from "@/lib/phone/format";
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

export function SignaturePortalFooter({ view }: { view: SignaturePortalView }) {
  const name = view.name.trim();
  const phone = view.phone?.trim() || null;
  const phoneLabel = phone ? formatPhoneDisplay(phone) || phone : null;
  const phoneHref = phone ? telHref(phone) : null;
  const email = view.email?.trim() || null;
  const brokerageName = view.brokerageName?.trim() || null;
  const darkWordmark = signaturePortalWordmarkOnDarkSrc(view.workspaceSlug);
  const addressLines = (view.brokerage.address ?? "")
    .split("\n")
    .map((line) => line.trim())
    .filter(Boolean);

  return (
    <footer className="bg-[#142B42] text-white">
      <div className="mx-auto grid max-w-[1600px] gap-8 px-4 py-10 sm:px-6 lg:grid-cols-[1.2fr_1fr] lg:px-8">
        <div className="flex flex-col items-start gap-2">
          {darkWordmark ? (
            <div className="w-[159px] sm:w-[239px]">
              <SignaturePortalDarkWordmark alt={name} size="footer" />
              {view.title ? (
                <p
                  className="mt-1.5 whitespace-nowrap text-sm leading-snug text-white/75"
                  style={{ paddingLeft: SIGNATURE_PORTAL_DARK_WORDMARK_TEXT_ORIGIN }}
                >
                  {view.title}
                </p>
              ) : null}
            </div>
          ) : view.logoUrl ? (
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
          {view.title && !darkWordmark ? (
            <p className="text-sm text-white/75">{view.title}</p>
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
          {email ? (
            <a href={`mailto:${email}`} className="text-sm text-white/80 hover:text-white">
              {email}
            </a>
          ) : null}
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
        </div>
      </div>
    </footer>
  );
}
