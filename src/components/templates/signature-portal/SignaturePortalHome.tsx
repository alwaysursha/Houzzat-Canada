import { HomeDeferredBody } from "@/components/home/HomeDeferredBody";
import { SignaturePortalHeroSearch } from "@/components/templates/signature-portal/SignaturePortalHeroSearch";
import { SignaturePortalMarketInsights } from "@/components/templates/signature-portal/SignaturePortalMarketInsights";
import { SignaturePortalMortgageCalculator } from "@/components/templates/signature-portal/SignaturePortalMortgageCalculator";
import { SignaturePortalNeighbourhoods } from "@/components/templates/signature-portal/SignaturePortalNeighbourhoods";
import { SignaturePortalTools } from "@/components/templates/signature-portal/SignaturePortalTools";
import type { MarketingPresentationBrand } from "@/lib/tenancy/marketing-presentation-brand";
import { resolveSignaturePortalView } from "@/lib/tenancy/templates/resolve-signature-portal-view";

export function SignaturePortalHome({
  brand,
  vowOnlyGuest,
}: {
  brand: MarketingPresentationBrand;
  vowOnlyGuest: boolean;
}) {
  const view = resolveSignaturePortalView(brand);
  const subtitle =
    view.tagline ||
    `Homes, neighbourhoods, and market insights from ${view.name}.`;

  return (
    <div className="bg-[#F7F5F2] text-[#101B2D]">
      <section className="relative min-h-[28rem] overflow-hidden">
        {/* eslint-disable-next-line @next/next/no-img-element -- optimized local hero */}
        <img
          src="/templates/signature-portal/hero-ontario-neighbourhood.webp"
          alt=""
          className="absolute inset-0 h-full w-full object-cover"
          fetchPriority="high"
        />
        <div className="absolute inset-0 bg-gradient-to-r from-[#142B42]/80 via-[#142B42]/45 to-[#142B42]/10" />
        <div className="relative mx-auto flex max-w-[1600px] flex-col justify-end gap-6 px-4 py-10 sm:px-6 lg:px-8 lg:py-14">
          <div className="max-w-2xl text-white">
            <h1 className="font-[family-name:var(--sp-font-head)] text-4xl font-semibold tracking-tight sm:text-5xl">
              Find Your Next Home in Ontario
            </h1>
            <p className="mt-3 max-w-xl text-base text-white/90">{subtitle}</p>
          </div>
          <SignaturePortalHeroSearch />
        </div>
      </section>
      <HomeDeferredBody
        vowOnlyGuest={vowOnlyGuest}
        cities={view.markets}
        layout="signature-portal"
      >
        <div className="space-y-12">
          <SignaturePortalNeighbourhoods view={view} />
          <SignaturePortalMarketInsights />
          <div className="grid gap-4 lg:grid-cols-2">
            <section className="rounded-2xl border border-[#DADCE0] bg-white p-5 shadow-[0_2px_8px_rgb(16_27_45/8%)]">
              <h2 className="font-[family-name:var(--sp-font-head)] text-xl font-semibold">
                What&apos;s My Home Worth?
              </h2>
              <p className="mt-1 text-sm text-[#5D6873]">
                Request an estimate from current market conditions. This is not a formal appraisal.
              </p>
              <form action="/home-valuation" method="get" className="mt-4 flex flex-col gap-2 sm:flex-row">
                <label className="sr-only" htmlFor="sp-valuation-address">Home address</label>
                <input
                  id="sp-valuation-address"
                  name="address"
                  required
                  minLength={3}
                  placeholder="Enter your address"
                  className="h-11 min-w-0 flex-1 rounded-lg border border-[#DADCE0] px-3 text-sm"
                />
                <button
                  type="submit"
                  className="h-11 rounded-lg bg-[#142B42] px-4 text-sm font-semibold text-white"
                >
                  Get estimate
                </button>
              </form>
            </section>
            <SignaturePortalMortgageCalculator />
          </div>
          <SignaturePortalTools view={view} />
        </div>
      </HomeDeferredBody>
    </div>
  );
}
