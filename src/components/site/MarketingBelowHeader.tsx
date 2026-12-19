"use client";

import { useEffect, useState } from "react";
import { usePathname, useSearchParams } from "next/navigation";
import { AccountVerifiedSuccessBanner } from "@/components/auth/AccountVerifiedSuccessBanner";
import { SavedSearchChipBar } from "@/components/account/SavedSearchChipBar";
import { HomepagePersonalizationBanner } from "@/components/home/HomepagePersonalizationBanner";
import { SeoFooterLinks } from "@/components/site/SeoFooterLinks";
import { SeoLocationProvider } from "@/components/site/SeoLocationContext";
import { SiteFooter } from "@/components/site/SiteFooter";
import { AgentSignatureFooter } from "@/components/templates/agent-signature/AgentSignatureFooter";
import { PrestigeCollectionFooter } from "@/components/templates/prestige-collection/PrestigeCollectionFooter";
import { PrestigePageBanner } from "@/components/templates/prestige-collection/PrestigePageBanner";
import { RoyalCollectionFooter } from "@/components/templates/royal-collection-one/RoyalCollectionFooter";
import { SignaturePortalFooter } from "@/components/templates/signature-portal/SignaturePortalFooter";
import { TeamSignatureFooter } from "@/components/templates/team-signature/TeamSignatureFooter";
import type { MarketingChromeBrand } from "@/lib/tenancy/resolve-marketing-tenancy";
import {
  isAgentSignatureTemplateId,
  isPrestigeCollectionOneTemplateId,
  isRoyalCollectionOneTemplateId,
  isSignaturePortalTemplateId,
  isTeamSignatureTemplateId,
} from "@/lib/tenancy/templates";
import { resolveAgentSignatureView } from "@/lib/tenancy/templates/resolve-agent-signature-view";
import { resolvePrestigeCollectionView } from "@/lib/tenancy/templates/resolve-prestige-collection-view";
import { resolveRoyalCollectionView } from "@/lib/tenancy/templates/resolve-royal-collection-view";
import { resolveSignaturePortalView } from "@/lib/tenancy/templates/resolve-signature-portal-view";
import { resolveTeamSignatureView } from "@/lib/tenancy/templates/resolve-team-signature-view";

/** Hides marketing chrome on immersive routes like /search and listing sheet. */
export function MarketingBelowHeader({
  cities,
  chromeBrand,
  children,
}: {
  cities: string[];
  chromeBrand: MarketingChromeBrand;
  children: React.ReactNode;
}) {
  const pathname = usePathname();
  const params = useSearchParams();
  const [framed, setFramed] = useState(() => {
    if (typeof window === "undefined") return false;
    try {
      return window.self !== window.top;
    } catch {
      return true;
    }
  });
  const isPro = pathname === "/pro" || pathname?.startsWith("/pro/");
  const immersive =
    pathname === "/search" ||
    pathname.startsWith("/search?") ||
    isPro;
  const listingSheet = params.get("sheet") === "1";
  const royalCollection = isRoyalCollectionOneTemplateId(chromeBrand.templateId);
  const prestigeCollection = isPrestigeCollectionOneTemplateId(chromeBrand.templateId);
  const signaturePortal = isSignaturePortalTemplateId(chromeBrand.templateId);
  // Search fills the first screen. Collection footers still follow it
  // so the page can scroll down to the brokerage footer.
  const showFooter =
    !listingSheet &&
    !framed &&
    (royalCollection || prestigeCollection || signaturePortal ? !isPro : !immersive);
  const prestigeSearchPage = prestigeCollection && immersive;
  const prestigeListingPage =
    prestigeCollection && pathname.startsWith("/listing");

  useEffect(() => {
    const frame = requestAnimationFrame(() => {
      try {
        setFramed(window.self !== window.top);
      } catch {
        setFramed(true);
      }
    });
    return () => cancelAnimationFrame(frame);
  }, []);

  if (isPro) {
    return <main className="min-h-0 flex-1">{children}</main>;
  }

  const hideChrome = immersive || listingSheet || framed;

  return (
    <SeoLocationProvider>
      <div
        className={
          prestigeSearchPage
            ? "flex flex-none flex-col"
            : "flex min-h-0 flex-1 flex-col"
        }
      >
        {!hideChrome && !(prestigeCollection && pathname === "/") && !prestigeListingPage && !(signaturePortal && (pathname === "/" || pathname.startsWith("/listing"))) ? <HomepagePersonalizationBanner cities={cities} /> : null}
        {!hideChrome && !(prestigeCollection && pathname === "/") && !prestigeListingPage && !(signaturePortal && (pathname === "/" || pathname.startsWith("/listing"))) ? <SavedSearchChipBar cities={cities} /> : null}
        <main
          className={prestigeSearchPage ? "flex-none" : "min-h-0 flex-1"}
          style={
            prestigeCollection && pathname !== "/" && !immersive
              ? { paddingTop: "var(--pc-fixed-header, 103px)" }
              : undefined
          }
        >
          {!hideChrome && pathname !== "/" ? (
            <AccountVerifiedSuccessBanner />
          ) : null}
          {prestigeCollection && pathname !== "/" && !immersive ? <PrestigePageBanner /> : null}
          {children}
        </main>
        {/* Bottom-nav clearance after footer — not on main (avoids a blank band above the footer).
            Listing pages put that clearance inside the footer so no blank band follows it. */}
        {showFooter ? (
          <div
            className={
              signaturePortal && pathname.startsWith("/listing")
                ? "pb-0"
                : pathname.startsWith("/listing")
                  ? "pb-[calc(4.5rem+var(--listing-action-pad-bottom,0px)+var(--rc-concierge-bar,0px))] md:pb-0"
                  : "pb-[calc(var(--mobile-bottom-nav,0px)+var(--rc-concierge-bar,0px))] md:pb-0"
            }
          >
            {!isAgentSignatureTemplateId(chromeBrand.templateId) &&
            !isTeamSignatureTemplateId(chromeBrand.templateId) &&
            !isRoyalCollectionOneTemplateId(chromeBrand.templateId) &&
            !isPrestigeCollectionOneTemplateId(chromeBrand.templateId) &&
            !isSignaturePortalTemplateId(chromeBrand.templateId) ? (
              <SeoFooterLinks fallbackCities={cities} />
            ) : null}
            {isAgentSignatureTemplateId(chromeBrand.templateId) ? (
              <AgentSignatureFooter
                view={resolveAgentSignatureView(chromeBrand)}
                fallbackCities={cities}
              />
            ) : isPrestigeCollectionOneTemplateId(chromeBrand.templateId) ? (
              <PrestigeCollectionFooter view={resolvePrestigeCollectionView(chromeBrand)} />
            ) : isRoyalCollectionOneTemplateId(chromeBrand.templateId) ? (
              <RoyalCollectionFooter view={resolveRoyalCollectionView(chromeBrand)} />
            ) : isTeamSignatureTemplateId(chromeBrand.templateId) ? (
              <TeamSignatureFooter
                view={resolveTeamSignatureView(chromeBrand)}
                fallbackCities={cities}
              />
            ) : isSignaturePortalTemplateId(chromeBrand.templateId) ? (
              <SignaturePortalFooter
                view={resolveSignaturePortalView(chromeBrand)}
                mobileClearance={pathname.startsWith("/listing")}
              />
            ) : (
              <SiteFooter chromeBrand={chromeBrand} />
            )}
          </div>
        ) : null}
      </div>
    </SeoLocationProvider>
  );
}
