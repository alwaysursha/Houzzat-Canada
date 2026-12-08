import Link from "next/link";
import { SignOutButton } from "@/components/auth/SignOutButton";
import prestigeCollectionStyles from "@/components/templates/prestige-collection/prestige-collection.module.css";
import { isPrestigeCollectionOneTemplateId } from "@/lib/tenancy/templates";
import {
  tenantAccountLabel,
  type MarketingPresentationBrand,
} from "@/lib/tenancy/marketing-presentation-brand";
import { resolvePrestigeCollectionView } from "@/lib/tenancy/templates/resolve-prestige-collection-view";

const ACCOUNT_NAV = [
  { href: "/account/chat", label: "Chat" },
  { href: "/preferences/email", label: "Preferences" },
  { href: "/account/notifications", label: "Notifications" },
  { href: "/route-planner", label: "Route Planner" },
  { href: "/account/saved", label: "Saved" },
  { href: "/account/notes", label: "Notes" },
  { href: "/account/searches", label: "Searches" },
  { href: "/account/watchlist", label: "Watchlist" },
  { href: "/account/activity", label: "Activity" },
  { href: "/search", label: "Search" },
  { href: "/", label: "Home" },
] as const;

export function AccountDashboardHeader({
  brand,
}: {
  brand: MarketingPresentationBrand | null;
}) {
  const prestige = Boolean(
    brand && isPrestigeCollectionOneTemplateId(brand.templateId),
  );
  const displayName = brand?.displayName ?? "Account";
  const view = brand && prestige ? resolvePrestigeCollectionView(brand) : null;
  const accountLabel = prestige
    ? "Account"
    : brand
      ? tenantAccountLabel(brand)
      : "Your account";
  const nav = [{ href: "/account", label: accountLabel }, ...ACCOUNT_NAV];

  return (
    <header className="sticky top-0 z-40">
      <div
        aria-hidden
        className={`${prestige ? "bg-[#060607]" : "bg-[#F4FAF7]"} [height:env(safe-area-inset-top,0px)]`}
      />
      <div
        className={
          prestige
            ? prestigeCollectionStyles.accountBar
            : "border-b border-line/80 bg-mist/85 backdrop-blur-md"
        }
      >
        <div className="mx-auto flex max-w-6xl flex-col gap-3 px-4 py-3 sm:px-6 md:flex-row md:items-center md:justify-between">
          {view?.logoUrl ? (
            <Link
              href="/"
              className={prestigeCollectionStyles.brand}
              aria-label={`${displayName} home`}
            >
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={view.logoUrl}
                alt=""
                className={
                  view.headerWordmark
                    ? prestigeCollectionStyles.brandWordmark
                    : undefined
                }
              />
            </Link>
          ) : (
            <div>
              <Link
                href="/"
                className={
                  prestige
                    ? prestigeCollectionStyles.accountName
                    : "font-display text-2xl text-ink"
                }
              >
                {displayName}
              </Link>
              <p
                className={
                  prestige
                    ? `mt-1 text-xs uppercase ${prestigeCollectionStyles.accountKicker}`
                    : "text-xs uppercase tracking-[0.14em] text-ink/45"
                }
              >
                {accountLabel}
              </p>
            </div>
          )}
          <nav className="hidden flex-wrap items-center gap-3 text-sm font-medium md:flex">
            {nav.map((item) => (
              <Link
                key={item.href}
                href={item.href}
                className="text-ink/70 transition hover:text-canopy"
              >
                {item.label}
              </Link>
            ))}
            <SignOutButton className="ml-1 border-l border-line pl-3" />
          </nav>
        </div>
      </div>
    </header>
  );
}
