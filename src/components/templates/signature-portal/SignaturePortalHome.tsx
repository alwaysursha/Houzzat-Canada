import Link from "next/link";
import { HomeDeferredBody } from "@/components/home/HomeDeferredBody";
import { SignaturePortalHeroSearch } from "@/components/templates/signature-portal/SignaturePortalHeroSearch";
import { SignaturePortalMarketInsights } from "@/components/templates/signature-portal/SignaturePortalMarketInsights";
import { MortgageCentre } from "@/components/mortgage/MortgageCentre";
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

  return (
    <div className="bg-[#F7F5F2] text-[#101B2D]">
      <section id="home-hero" className="relative isolate overflow-hidden">
        {/* eslint-disable-next-line @next/next/no-img-element -- optimized local hero */}
        <img
          src="/templates/signature-portal/hero-ontario-neighbourhood.webp"
          alt=""
          className="absolute inset-0 h-full w-full object-cover object-[center_35%] sm:object-center"
          fetchPriority="high"
        />
        <div className="absolute inset-0 bg-gradient-to-r from-[#142B42]/88 via-[#142B42]/62 to-[#142B42]/38" />
        <div className="absolute inset-0 bg-gradient-to-t from-[#142B42]/55 via-transparent to-[#142B42]/25" />
        <div className="relative mx-auto flex w-full max-w-[1600px] flex-col items-center gap-5 px-4 py-12 sm:gap-6 sm:px-6 sm:py-16 lg:items-start lg:px-8 lg:py-20">
          <div className="w-full max-w-3xl text-center text-white lg:text-left">
            <h1 className="font-[family-name:var(--sp-font-head)] text-[clamp(1.85rem,5.4vw,3.35rem)] font-semibold leading-[1.15] tracking-tight">
              Find Your Next Home in Ontario
            </h1>
          </div>
          <div className="flex w-full max-w-3xl flex-col items-stretch gap-3">
            <SignaturePortalHeroSearch />
            <Link
              href="/home-valuation"
              className="inline-flex h-12 w-full items-center justify-center rounded-xl border border-[#D3B46D]/80 bg-[#142B42]/55 px-5 text-sm font-semibold tracking-wide text-[#F7F5F2] shadow-[0_8px_24px_rgb(16_27_45/18%)] backdrop-blur-sm hover:bg-[#142B42]/75 md:h-11 md:w-auto md:self-center lg:self-start"
            >
              What&apos;s My Home Worth?
            </Link>
          </div>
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
            <MortgageCentre compact />
          </div>
          <SignaturePortalTools view={view} />
        </div>
      </HomeDeferredBody>
    </div>
  );
}
