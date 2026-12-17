"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { formatPrice } from "@/lib/listings/constants";
import type { HomeAreaCardData } from "@/lib/geo/home-area-stats";

type Payload = {
  places?: HomeAreaCardData[];
  error?: string;
};

export function SignaturePortalMarketInsights() {
  const [places, setPlaces] = useState<HomeAreaCardData[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    void fetch("/api/geo/home-areas", { signal: controller.signal })
      .then(async (response) => {
        const data = (await response.json()) as Payload;
        if (!response.ok) {
          setError(data.error ?? "Market insights are unavailable.");
          setPlaces([]);
          return;
        }
        setPlaces(data.places ?? []);
      })
      .catch((reason: unknown) => {
        if (reason instanceof DOMException && reason.name === "AbortError") return;
        setError("Market insights are unavailable.");
        setPlaces([]);
      });
    return () => controller.abort();
  }, []);

  const featured = places?.[0] ?? null;

  return (
    <section id="market-insights" className="scroll-mt-24" aria-labelledby="sp-insights-heading">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 id="sp-insights-heading" className="font-[family-name:var(--sp-font-head)] text-2xl font-semibold text-[#101B2D]">
            Market Insights
          </h2>
          <p className="mt-1 text-sm text-[#5D6873]">
            Figures come from current listing samples. Empty values stay blank.
          </p>
        </div>
        <Link href="/areas" className="text-sm font-semibold text-[#142B42]">
          View all areas
        </Link>
      </div>
      {places == null ? (
        <p className="mt-4 text-sm text-[#5D6873]" aria-live="polite">Loading market insights…</p>
      ) : error ? (
        <p className="mt-4 text-sm text-[#5D6873]" role="status">{error}</p>
      ) : !featured ? (
        <p className="mt-4 text-sm text-[#5D6873]">No market sample is available for this workspace yet.</p>
      ) : (
        <div className="mt-4 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
          <Stat label="Median list price" value={featured.medianListPrice != null ? formatPrice(featured.medianListPrice) : "Unavailable"} detail={featured.displayName} />
          <Stat label="Active listings" value={String(featured.activeCount)} detail="In the current sample" />
          <Stat label="Days on market" value={featured.avgDaysOnMarket != null ? String(Math.round(featured.avgDaysOnMarket)) : "Unavailable"} detail="Average in the sample" />
          <Stat label="Sale-to-list ratio" value="Unavailable" detail="Not in this market sample" />
        </div>
      )}
    </section>
  );
}

function Stat({
  label,
  value,
  detail,
}: {
  label: string;
  value: string;
  detail: string;
}) {
  return (
    <div className="rounded-xl border border-[#DADCE0] bg-white p-4 shadow-[0_2px_8px_rgb(16_27_45/8%)]">
      <p className="text-xs font-medium uppercase tracking-wide text-[#5D6873]">{label}</p>
      <p className="mt-2 font-[family-name:var(--sp-font-head)] text-2xl font-semibold text-[#101B2D]">{value}</p>
      <p className="mt-1 text-sm text-[#5D6873]">{detail}</p>
    </div>
  );
}
