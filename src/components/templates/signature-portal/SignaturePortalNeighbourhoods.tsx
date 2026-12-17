import Link from "next/link";
import type { SignaturePortalView } from "@/lib/tenancy/templates/resolve-signature-portal-view";

const IMAGES = [
  "/templates/signature-portal/lifestyle-downtown.webp",
  "/templates/signature-portal/lifestyle-waterfront.webp",
  "/templates/signature-portal/lifestyle-park.webp",
] as const;

export function SignaturePortalNeighbourhoods({
  view,
}: {
  view: SignaturePortalView;
}) {
  const places =
    view.markets.length > 0
      ? view.markets.slice(0, 3)
      : ["Ontario"];

  return (
    <section aria-labelledby="sp-neighbourhoods-heading">
      <h2 id="sp-neighbourhoods-heading" className="font-[family-name:var(--sp-font-head)] text-2xl font-semibold text-[#101B2D]">
        Explore Neighbourhoods
      </h2>
      <p className="mt-1 text-sm text-[#5D6873]">
        Photos are representative lifestyle images, not verified views of a specific place.
      </p>
      <div className="mt-4 grid gap-4 md:grid-cols-3">
        {places.map((place, index) => (
          <Link
            key={place}
            href={
              place === "Ontario"
                ? "/search?transactionType=SALE"
                : `/search?city=${encodeURIComponent(place)}`
            }
            className="group overflow-hidden rounded-2xl border border-[#DADCE0] bg-white shadow-[0_2px_8px_rgb(16_27_45/8%)]"
          >
            {/* eslint-disable-next-line @next/next/no-img-element -- local optimized lifestyle asset */}
            <img
              src={IMAGES[index % IMAGES.length]}
              alt=""
              className="aspect-[16/10] w-full object-cover"
              loading="eager"
            />
            <div className="p-4">
              <p className="font-[family-name:var(--sp-font-head)] text-lg font-semibold text-[#101B2D]">
                {place}
              </p>
              <p className="mt-1 text-xs text-[#5D6873]">Representative image</p>
            </div>
          </Link>
        ))}
      </div>
    </section>
  );
}
