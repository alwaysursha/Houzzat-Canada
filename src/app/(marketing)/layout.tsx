import type { Metadata } from "next";
import { headers } from "next/headers";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { AdsTrackingPixels } from "@/components/ads/AdsTrackingPixels";
import { UtmCapture } from "@/components/ads/UtmCapture";
import { JsonLd } from "@/components/seo/JsonLd";
import { MarketingBelowHeader } from "@/components/site/MarketingBelowHeader";
import { MarketingChromeGate } from "@/components/site/MarketingChromeGate";
import { SiteHeader } from "@/components/site/SiteHeader";
import { MobileBottomNav } from "@/components/site/MobileBottomNav";
import { ScrollToTopButton } from "@/components/site/ScrollToTopButton";
import { RoutePlannerFloatingChip } from "@/components/route-planner/RoutePlannerFloatingChip";
import { CustomerChatFab } from "@/components/customer-chat/CustomerChatFab";
import { ListingSheetHostLazy } from "@/components/mobile/ListingSheetHostLazy";
import { TenantBrandProvider } from "@/components/tenancy/TenantBrandProvider";
import { TenantThemeStyle } from "@/components/tenancy/TenantThemeStyle";
import { AgentSignatureHeader } from "@/components/templates/agent-signature/AgentSignatureHeader";
import { PrestigeCollectionHeader } from "@/components/templates/prestige-collection/PrestigeCollectionHeader";
import { PRESTIGE_INTRO_BOOT_SCRIPT, PrestigeExperience } from "@/components/templates/prestige-collection/PrestigeExperience";
import { prestigeCollectionFonts } from "@/components/templates/prestige-collection/prestige-collection-fonts";
import prestigeCollectionStyles from "@/components/templates/prestige-collection/prestige-collection.module.css";
import { RoyalCollectionHeader } from "@/components/templates/royal-collection-one/RoyalCollectionHeader";
import { royalCollectionFonts } from "@/components/templates/royal-collection-one/royal-collection-fonts";
import royalCollectionStyles from "@/components/templates/royal-collection-one/royal-collection.module.css";
import { SignaturePortalHeader } from "@/components/templates/signature-portal/SignaturePortalHeader";
import { signaturePortalFonts } from "@/components/templates/signature-portal/signature-portal-fonts";
import { TeamSignatureHeader } from "@/components/templates/team-signature/TeamSignatureHeader";
import { OwnerTemplatePreviewBar } from "@/components/templates/OwnerTemplatePreviewBar";
import { TemplatePresentationProvider } from "@/components/templates/TemplatePresentationProvider";
import { HIGH_OCTANE_STAGING_WORKSPACE_SLUG } from "@/lib/tenancy/templates/high-octane-staging-slug";
import { suggestedCitiesForLocation } from "@/lib/geo/regions";
import { readWorkspaceListingInventoryMode } from "@/lib/listings/demo/access";
import { DEMO_WEBSITE_NOTICE, demoInventoryAllowed } from "@/lib/listings/demo/policy";
import {
  isAgentSignatureTemplateId,
  isPrestigeCollectionOneTemplateId,
  isRoyalCollectionOneTemplateId,
  isSignaturePortalTemplateId,
  isTeamSignatureTemplateId,
} from "@/lib/tenancy/templates";
import { resolveAgentSignatureView } from "@/lib/tenancy/templates/resolve-agent-signature-view";
import { resolvePrestigeCollectionView } from "@/lib/tenancy/templates/resolve-prestige-collection-view";
import {
  isHighOctaneConceptFixture,
  resolveRoyalCollectionView,
} from "@/lib/tenancy/templates/resolve-royal-collection-view";
import { RoyalCollectionPreviewGuard } from "@/components/templates/royal-collection-one/RoyalCollectionPreviewGuard";
import { resolveSignaturePortalView } from "@/lib/tenancy/templates/resolve-signature-portal-view";
import { resolveTeamSignatureView } from "@/lib/tenancy/templates/resolve-team-signature-view";
import { resolveCanonicalPublicOrigin } from "@/lib/tenancy/canonical-public-origin";
import {
  resolveMarketingPresentationBrand,
  resolveMarketingTenancy,
} from "@/lib/tenancy/resolve-marketing-tenancy";
import {
  buildMarketingRootMetadata,
  organizationJsonLdForTenancy,
} from "@/lib/tenancy/tenant-seo";
import { whatsappNumberFromPresentationBrand } from "@/lib/tenancy/resolve-tenant-whatsapp";
import { PLATFORM_PRODUCT_NAME } from "@/lib/constants";
import { resolveWorkspaceTracking } from "@/lib/ads/workspace-tracking";
import { isHouzzatProPlatformBootstrapRequest } from "@/lib/mobile/platform-bootstrap-request";
import {
  HOUZZATPRO_SUPPORT_DOCUMENT_TITLE,
  isHouzzatProPlatformSupportRequest,
  PLATFORM_SUSPENDED_DOCUMENT_TITLE,
} from "@/lib/platform/status";
import {
  BOOK_DEMO_DOCUMENT_TITLE,
  PLATFORM_HOME_DOCUMENT_DESCRIPTION,
  PLATFORM_HOME_DOCUMENT_TITLE,
  isHouzzatProPlatformBookDemoRequest,
  isHouzzatProPlatformHomeRequest,
  isHouzzatProPlatformMarketingShellRequest,
} from "@/lib/platform/public";
import { isHouzzatProPlatformPrivateOfferRequest } from "@/lib/platform/offers/private-offer-request";
import { PRIVATE_OFFER_DOCUMENT_TITLE } from "@/lib/platform/offers/private-offer-copy";
import { resolvePlatformSuspendedHost } from "@/lib/platform/status/resolve-suspended-host";
import {
  PlatformSuspendedPage,
} from "@/components/platform/status/PlatformSuspendedPage";
import { TechnicalSupportBannerSlot } from "@/components/technical-support/TechnicalSupportBannerSlot";
import { TechnicalReadOnlyGuard } from "@/components/technical-support/TechnicalReadOnlyGuard";
import { buildSyntheticRequestFromHeaders } from "@/lib/tenancy/auth-origin";
import { resolveTechnicalSupportSession } from "@/lib/technical-support/session";
import { PlatformMarketingFooter } from "@/components/platform/public/PlatformMarketingFooter";
import { PlatformMarketingHeader } from "@/components/platform/public/PlatformMarketingHeader";
import { isHouzzatProOwnedChromeRequest } from "@/lib/platform/public/public-site-paths";
import { isPublicCmaSharePath } from "@/lib/cma/share-access";
import { isCmaStagingHostname } from "@/lib/staging/isolation";

/** Hostname-aware tenancy — must not be statically generated (see tenancy-cache-policy). */
export const dynamic = "force-dynamic";

/** The report page owns its brand. A preview host is not a tenant website. */
async function isPublicCmaShareRequest(): Promise<boolean> {
  const headerStore = await headers();
  const raw =
    headerStore.get("x-houzzat-request-path") ??
    headerStore.get("next-url") ??
    "";
  return isPublicCmaSharePath(raw);
}

/** Staging agents sign in on this host. It is not a customer website. */
async function isCmaStagingAuthRequest(): Promise<boolean> {
  const headerStore = await headers();
  if (!isCmaStagingHostname(headerStore.get("host"))) return false;
  const raw =
    headerStore.get("x-houzzat-request-path") ??
    headerStore.get("next-url") ??
    "";
  const path = raw.split("?")[0] ?? "";
  return path === "/auth" || path.startsWith("/auth/");
}

export async function generateMetadata(): Promise<Metadata> {
  if (await isPublicCmaShareRequest() || (await isCmaStagingAuthRequest())) {
    return {
      robots: { index: false, follow: false, nocache: true },
    };
  }
  if (await isHouzzatProPlatformBootstrapRequest()) {
    return { title: PLATFORM_PRODUCT_NAME, robots: { index: false, follow: false } };
  }
  if (await isHouzzatProPlatformSupportRequest()) {
    return {
      title: HOUZZATPRO_SUPPORT_DOCUMENT_TITLE,
      robots: { index: false, follow: false },
    };
  }
  if (await isHouzzatProPlatformBookDemoRequest()) {
    return {
      title: BOOK_DEMO_DOCUMENT_TITLE,
      robots: { index: true, follow: true },
    };
  }
  if (await isHouzzatProPlatformPrivateOfferRequest()) {
    return {
      title: PRIVATE_OFFER_DOCUMENT_TITLE,
      robots: {
        index: false,
        follow: false,
        nocache: true,
        googleBot: { index: false, follow: false, noimageindex: true },
      },
    };
  }
  if (await isHouzzatProPlatformHomeRequest()) {
    return {
      title: PLATFORM_HOME_DOCUMENT_TITLE,
      description: PLATFORM_HOME_DOCUMENT_DESCRIPTION,
      robots: { index: true, follow: true },
    };
  }
  if (await isHouzzatProPlatformMarketingShellRequest()) {
    // /terms and /privacy supply their own page metadata; keep indexable shell.
    return {
      robots: { index: true, follow: true },
    };
  }
  if (await resolvePlatformSuspendedHost()) {
    return {
      title: PLATFORM_SUSPENDED_DOCUMENT_TITLE,
      robots: { index: false, follow: false },
    };
  }
  const tenancy = await resolveMarketingTenancy();
  if (!tenancy) {
    return { title: "Not found" };
  }
  const previewBrand = await resolveMarketingPresentationBrand();
  if (previewBrand && isHighOctaneConceptFixture(previewBrand)) {
    return {
      title: { absolute: "HIGH OCTANE Real Estate — Design Preview" },
      description: "Local design preview. Actions are disabled.",
      robots: {
        index: false,
        follow: false,
        nocache: true,
        googleBot: { index: false, follow: false, noimageindex: true },
      },
    };
  }
  const canonicalOrigin = await resolveCanonicalPublicOrigin(
    tenancy.workspaceId,
    tenancy.hostname,
    tenancy.origin.startsWith("http://") ? "http:" : "https:",
  );
  const metadata = buildMarketingRootMetadata(tenancy, canonicalOrigin);
  const inventoryMode = await readWorkspaceListingInventoryMode(tenancy.workspaceId);
  if (demoInventoryAllowed({ mode: inventoryMode, workspaceId: tenancy.workspaceId })) {
    return {
      ...metadata,
      robots: {
        index: false,
        follow: false,
        nocache: true,
        googleBot: { index: false, follow: false, noimageindex: true },
      },
    };
  }
  return metadata;
}

export default async function MarketingLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  if (await isPublicCmaShareRequest() || (await isCmaStagingAuthRequest())) {
    return <>{children}</>;
  }

  if (await isHouzzatProPlatformBootstrapRequest()) {
    return <>{children}</>;
  }

  if (await isHouzzatProPlatformSupportRequest()) {
    return <>{children}</>;
  }

  if (await isHouzzatProPlatformBookDemoRequest()) {
    return <>{children}</>;
  }

  if (await isHouzzatProPlatformPrivateOfferRequest()) {
    return <>{children}</>;
  }

  // Approved HouzzatPRO homepage owns its header and footer.
  // Terms, privacy, pricing, and templates keep the shared sales shell.
  if (await isHouzzatProPlatformHomeRequest()) {
    return <>{children}</>;
  }

  if (await isHouzzatProOwnedChromeRequest()) {
    return <>{children}</>;
  }

  // V1 SaaS sales shell: /terms, /privacy, /pricing, /templates on houzzatpro.com / www only.
  // Does not resolve tenancy and does not grant tenant authority.
  if (await isHouzzatProPlatformMarketingShellRequest()) {
    return (
      <div className="flex min-h-dvh flex-col bg-[#f7f8f7] text-slate-900">
        <PlatformMarketingHeader />
        <main className="flex-1">{children}</main>
        <PlatformMarketingFooter />
      </div>
    );
  }

  if (await resolvePlatformSuspendedHost()) {
    return <PlatformSuspendedPage />;
  }

  const tenancy = await resolveMarketingTenancy();
  if (!tenancy) {
    notFound();
  }
  const chromeBrand = await resolveMarketingPresentationBrand();
  if (!chromeBrand) {
    notFound();
  }
  const supportRequest = await buildSyntheticRequestFromHeaders();
  const technicalSupport = supportRequest
    ? await resolveTechnicalSupportSession(supportRequest)
    : null;

  const inventoryMode = await readWorkspaceListingInventoryMode(tenancy.workspaceId);
  const demoWebsite = demoInventoryAllowed({
    mode: inventoryMode,
    workspaceId: tenancy.workspaceId,
  });
  const cities = suggestedCitiesForLocation({ limit: 12 });
  const phone =
    whatsappNumberFromPresentationBrand(chromeBrand) ?? undefined;

  const agentSignature = isAgentSignatureTemplateId(chromeBrand.templateId);
  const agentSignatureView = agentSignature
    ? resolveAgentSignatureView(chromeBrand)
    : null;
  const teamSignature = isTeamSignatureTemplateId(chromeBrand.templateId);
  const teamSignatureView = teamSignature
    ? resolveTeamSignatureView(chromeBrand)
    : null;
  const royalCollection = isRoyalCollectionOneTemplateId(chromeBrand.templateId);
  const royalCollectionView = royalCollection
    ? resolveRoyalCollectionView(chromeBrand)
    : null;
  const prestigeCollection = isPrestigeCollectionOneTemplateId(chromeBrand.templateId);
  const prestigeCollectionView = prestigeCollection
    ? resolvePrestigeCollectionView(chromeBrand)
    : null;
  const signaturePortal = isSignaturePortalTemplateId(chromeBrand.templateId);
  const signaturePortalView = signaturePortal
    ? resolveSignaturePortalView(chromeBrand)
    : null;
  const requestPath = (await headers()).get("x-houzzat-request-path") ?? "";
  const heroChatWithScroll =
    Boolean(royalCollectionView?.heroPortrait) && requestPath === "/";
  const tracking = await resolveWorkspaceTracking(tenancy.workspaceId);

  return (
    <TenantBrandProvider brand={chromeBrand}>
      <TemplatePresentationProvider
        templateId={chromeBrand.templateId}
        quietCollection={
          chromeBrand.workspaceSlug === HIGH_OCTANE_STAGING_WORKSPACE_SLUG &&
          chromeBrand.authorizedListingSource !== true
        }
      >
        <TenantThemeStyle
          colors={chromeBrand.colors}
          isHouzzatWorkspace={chromeBrand.isHouzzatWorkspace}
          templateId={chromeBrand.templateId}
        />
        <div
          className={`flex min-h-dvh flex-col${
            royalCollection ? ` ${royalCollectionFonts} ${royalCollectionStyles.shell}` : ""
          }${
            prestigeCollection
              ? ` ${prestigeCollectionFonts} ${prestigeCollectionStyles.shell}`
              : ""
          }${signaturePortal ? ` ${signaturePortalFonts} bg-[#F7F5F2]` : ""}`}
        >
          <TechnicalSupportBannerSlot />
          <TechnicalReadOnlyGuard />
          {demoWebsite ? (
            <p className="border-b border-amber-200/80 bg-amber-50 px-4 py-1.5 text-center text-[11px] font-medium tracking-wide text-amber-950">
              {DEMO_WEBSITE_NOTICE}
            </p>
          ) : null}
          {prestigeCollection && prestigeCollectionView ? (
            <>
              <script dangerouslySetInnerHTML={{ __html: PRESTIGE_INTRO_BOOT_SCRIPT }} />
              <div className={prestigeCollectionStyles.introBoot} aria-hidden="true" />
              <div className={prestigeCollectionStyles.grain} aria-hidden="true" />
              <PrestigeExperience view={prestigeCollectionView} />
            </>
          ) : null}
          {chromeBrand.templatePreview?.active ? (
            <OwnerTemplatePreviewBar
              displayLabel={chromeBrand.templatePreview.displayLabel}
              themeId={chromeBrand.templatePreview.themeId}
            />
          ) : null}
          {royalCollectionView?.displayFixtureId ? (
            <RoyalCollectionPreviewGuard />
          ) : null}
          {isHighOctaneConceptFixture(chromeBrand) ? null : (
            <JsonLd
              data={organizationJsonLdForTenancy(
                tenancy,
                chromeBrand.canonicalOrigin,
                { telephone: phone },
              )}
            />
          )}
          {technicalSupport ? null : (
            <>
              <AdsTrackingPixels
                ga4MeasurementId={tracking.ga4MeasurementId}
                googleAdsId={tracking.googleAdsId}
                metaPixelId={tracking.metaPixelId}
              />
              <Suspense fallback={null}>
                <UtmCapture />
              </Suspense>
            </>
          )}
          <Suspense fallback={null}>
            <MarketingChromeGate>
              {agentSignature && agentSignatureView ? (
                <AgentSignatureHeader view={agentSignatureView} />
              ) : prestigeCollection && prestigeCollectionView ? (
                <PrestigeCollectionHeader view={prestigeCollectionView} />
              ) : royalCollection && royalCollectionView ? (
                <RoyalCollectionHeader
                  view={royalCollectionView}
                  previewBarActive={Boolean(chromeBrand.templatePreview?.active)}
                />
              ) : teamSignature && teamSignatureView ? (
                <TeamSignatureHeader
                  view={teamSignatureView}
                  previewBarActive={Boolean(
                    chromeBrand.templatePreview?.active,
                  )}
                />
              ) : signaturePortal && signaturePortalView ? (
                <SignaturePortalHeader view={signaturePortalView} />
              ) : (
                <SiteHeader chromeBrand={chromeBrand} />
              )}
            </MarketingChromeGate>
          </Suspense>
          <Suspense fallback={null}>
            <MarketingBelowHeader cities={cities} chromeBrand={chromeBrand}>
              {children}
            </MarketingBelowHeader>
          </Suspense>
          <Suspense fallback={null}>
            <MarketingChromeGate>
              <RoutePlannerFloatingChip />
              {royalCollectionView?.displayFixtureId || heroChatWithScroll ? null : (
                <CustomerChatFab />
              )}
              <ScrollToTopButton />
              <MobileBottomNav cities={cities} chromeBrand={chromeBrand} />
            </MarketingChromeGate>
          </Suspense>
          <ListingSheetHostLazy />
        </div>
      </TemplatePresentationProvider>
    </TenantBrandProvider>
  );
}
