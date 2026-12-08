import { Suspense } from "react";
import { MlsDisclaimer } from "@/components/compliance/MlsDisclaimer";
import { SearchExperience } from "@/components/listings/SearchExperience";

/** Live property search. Not imported by the HIGH OCTANE design preview. */
export function OperationalPropertySearch({ prestige = false }: { prestige?: boolean }) {
  return (
    <div
      className={
        prestige
          ? "flex flex-col overflow-visible bg-mist"
          : "flex flex-col overflow-hidden bg-mist"
      }
      data-prestige-search={prestige ? "" : undefined}
      style={
        prestige
          ? undefined
          : {
              marginTop: "var(--rc-fixed-header, 0px)",
              height:
                "calc(100dvh - var(--rc-fixed-header, var(--site-header-stack, 4rem)) - var(--mobile-bottom-nav, 0px))",
            }
      }
    >
      <Suspense
        fallback={
          <div className="flex flex-1 items-center justify-center text-sm text-ink/50">
            Loading search…
          </div>
        }
      >
        <SearchExperience />
      </Suspense>
      {prestige ? null : (
      <div
        data-rc-search-disclaimer=""
        className="shrink-0 border-t border-line/80 bg-surface px-3 py-1 sm:px-4 sm:py-1.5 [[data-mobile-bottom-nav='0']_&]:pb-[max(0.25rem,env(safe-area-inset-bottom,0px))]"
      >
        {/* ≤1023: collapsed disclosure (full approved copy on expand). Desktop: full text. */}
        <MlsDisclaimer compact className="lg:hidden" />
        <MlsDisclaimer className="hidden text-[10px] leading-snug text-ink/40 lg:block" />
      </div>
      )}
    </div>
  );
}
