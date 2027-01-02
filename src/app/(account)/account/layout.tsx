import type { Metadata } from "next";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { AccountDashboardHeader } from "@/components/account/AccountDashboardHeader";
import { AccountVerifiedSuccessSlot } from "@/components/account/AccountVerifiedSuccessSlot";
import { CustomerChatFab } from "@/components/customer-chat/CustomerChatFab";
import { MobileBottomNav } from "@/components/site/MobileBottomNav";
import { ListingSheetHostLazy } from "@/components/mobile/ListingSheetHostLazy";
import { TenantBrandProvider } from "@/components/tenancy/TenantBrandProvider";
import { TenantThemeStyle } from "@/components/tenancy/TenantThemeStyle";
import { PRESTIGE_INTRO_BOOT_SCRIPT, PrestigeExperience } from "@/components/templates/prestige-collection/PrestigeExperience";
import { PrestigeCollectionFooter } from "@/components/templates/prestige-collection/PrestigeCollectionFooter";
import { PrestigePageBanner } from "@/components/templates/prestige-collection/PrestigePageBanner";
import { prestigeCollectionFonts } from "@/components/templates/prestige-collection/prestige-collection-fonts";
import prestigeCollectionStyles from "@/components/templates/prestige-collection/prestige-collection.module.css";
import { RoyalCollectionFooter } from "@/components/templates/royal-collection-one/RoyalCollectionFooter";
import { royalCollectionFonts } from "@/components/templates/royal-collection-one/royal-collection-fonts";
import royalCollectionStyles from "@/components/templates/royal-collection-one/royal-collection.module.css";
import {
  isPrestigeCollectionOneTemplateId,
  isRoyalCollectionOneTemplateId,
} from "@/lib/tenancy/templates";
import { resolvePrestigeCollectionView } from "@/lib/tenancy/templates/resolve-prestige-collection-view";
import { resolveRoyalCollectionView } from "@/lib/tenancy/templates/resolve-royal-collection-view";
import { requireCustomerUser } from "@/lib/account";
import { accountSignInHref } from "@/lib/account/account-sign-in-callback";
import { auth } from "@/lib/auth";
import { TECHNICAL_STAFF_PORTAL_PATH } from "@/lib/technical-support/credentials-constants";
import { userIsTechnicalStaff } from "@/lib/technical-support/credentials";
import { isDatabaseUnavailableError } from "@/lib/errors";
import { getRequestAppShell } from "@/lib/mobile/app-shell-server";
import { shouldRedirectStaffAccountToCrm } from "@/lib/mobile/app-shell";
import { resolveCanonicalPublicOrigin } from "@/lib/tenancy/canonical-public-origin";
import {
  resolveMarketingPresentationBrand,
  resolveMarketingTenancy,
} from "@/lib/tenancy/resolve-marketing-tenancy";
import { buildMarketingRootMetadata } from "@/lib/tenancy/tenant-seo";
import { PLATFORM_SUSPENDED_DOCUMENT_TITLE } from "@/lib/platform/status";
import { resolvePlatformSuspendedHost } from "@/lib/platform/status/resolve-suspended-host";
import { PlatformSuspendedPage } from "@/components/platform/status/PlatformSuspendedPage";

export const dynamic = "force-dynamic";

export async function generateMetadata(): Promise<Metadata> {
  if (await resolvePlatformSuspendedHost()) {
    return {
      title: PLATFORM_SUSPENDED_DOCUMENT_TITLE,
      robots: { index: false, follow: false },
    };
  }
  const tenancy = await resolveMarketingTenancy();
  if (!tenancy) {
    return { title: "Account" };
  }
  const canonicalOrigin = await resolveCanonicalPublicOrigin(
    tenancy.workspaceId,
    tenancy.hostname,
    tenancy.origin.startsWith("http://") ? "http:" : "https:",
  );
  const root = buildMarketingRootMetadata(tenancy, canonicalOrigin);
  return {
    ...root,
    title: {
      default: `Account | ${tenancy.brand.displayName}`,
      template: `%s | ${tenancy.brand.displayName}`,
    },
  };
}

export default async function AccountLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  if (await resolvePlatformSuspendedHost()) {
    return <PlatformSuspendedPage />;
  }

  let session;
  try {
    session = await auth();
  } catch (error) {
    console.error("[account-layout] auth failed", error);
    throw error;
  }

  if (!session?.user) {
    const headerStore = await headers();
    const requestPath =
      headerStore.get("x-houzzat-request-path") ??
      headerStore.get("next-url") ??
      "";
    redirect(accountSignInHref(requestPath));
  }

  if (session.user.id && (await userIsTechnicalStaff(session.user.id))) {
    redirect(TECHNICAL_STAFF_PORTAL_PATH);
  }

  let customer;
  try {
    customer = await requireCustomerUser();
  } catch (error) {
    if (isDatabaseUnavailableError(error)) throw error;
    console.error("[account-layout] customer load failed", error);
    throw error;
  }

  if (!customer) {
    redirect("/auth/sign-out");
  }

  if (shouldRedirectStaffAccountToCrm(await getRequestAppShell())) {
    if (session.user.role === "ADMIN") {
      redirect("/admin");
    }
    if (session.user.role === "AGENT") {
      redirect("/agent");
    }
  }

  const chromeBrand = await resolveMarketingPresentationBrand();

  const prestigeAccount = Boolean(
    chromeBrand && isPrestigeCollectionOneTemplateId(chromeBrand.templateId),
  );

  const shell = (
    <div
      className={`min-h-full bg-mist${
        prestigeAccount ? ` ${prestigeCollectionFonts} ${prestigeCollectionStyles.shell}` : ""
      }`}
    >
      {prestigeAccount && chromeBrand ? (
        <>
          <script dangerouslySetInnerHTML={{ __html: PRESTIGE_INTRO_BOOT_SCRIPT }} />
          <div className={prestigeCollectionStyles.introBoot} aria-hidden="true" />
          <PrestigeExperience view={resolvePrestigeCollectionView(chromeBrand)} />
        </>
      ) : null}
      <AccountDashboardHeader brand={chromeBrand} />
      <main className="mx-auto max-w-6xl px-4 py-10 pb-[calc(2.5rem+var(--mobile-bottom-nav,0px))] sm:px-6 md:pb-10">
        {prestigeAccount ? <PrestigePageBanner framed /> : null}
        <AccountVerifiedSuccessSlot />
        {children}
      </main>
      {chromeBrand && isPrestigeCollectionOneTemplateId(chromeBrand.templateId) ? (
        <div className={`${prestigeCollectionFonts} ${prestigeCollectionStyles.shell}`}>
          <PrestigeCollectionFooter view={resolvePrestigeCollectionView(chromeBrand)} />
        </div>
      ) : null}
      {chromeBrand && isRoyalCollectionOneTemplateId(chromeBrand.templateId) ? (
        <div className={`${royalCollectionFonts} ${royalCollectionStyles.shell}`}>
          <RoyalCollectionFooter view={resolveRoyalCollectionView(chromeBrand)} />
        </div>
      ) : null}
      <MobileBottomNav chromeBrand={chromeBrand ?? undefined} />
      {chromeBrand ? <CustomerChatFab /> : null}
    </div>
  );

  if (!chromeBrand) {
    return shell;
  }

  return (
    <TenantBrandProvider brand={chromeBrand}>
      <TenantThemeStyle
        colors={chromeBrand.colors}
        isHouzzatWorkspace={chromeBrand.isHouzzatWorkspace}
      />
      {shell}
      <ListingSheetHostLazy />
    </TenantBrandProvider>
  );
}
