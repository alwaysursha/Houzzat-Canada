"use client";

import { useEffect, useLayoutEffect, useRef, type ReactNode } from "react";
import { useSession } from "next-auth/react";
import { useAuthModal } from "@/components/auth/AuthModalProvider";
import { browserCaptureIntentStore } from "@/components/auth/capture-intent-browser";
import { syncViewListingGate } from "@/lib/auth/view-listing-intent";
import { reportFunnelEvent } from "@/lib/funnel/browser";
import { shouldReportRegistrationGateShown } from "@/lib/funnel/client-signals";
import { acquireScrollLock } from "@/lib/scroll-lock";
import { normalizeListingAccessMls } from "@/lib/listings/anonymous-listing-access";
import { isSyntheticDemoListing } from "@/lib/listings/demo/policy";

/**
 * Client overlay for the anonymous first-listing-detail gate.
 * The server-rendered listing stays in the tree underneath (SSR/SEO preserved).
 * Search/map result cards are not gated.
 * Synthetic DEMO- listings already require an authorized preview, so they stay readable.
 */
export function ListingAccessGate({
  mlsNumber,
  callbackPath,
  signedIn,
  children,
}: {
  mlsNumber: string;
  callbackPath: string;
  signedIn: boolean;
  children: ReactNode;
}) {
  const { status } = useSession();
  const { openAuth, closeAuth } = useAuthModal();
  const closeAuthRef = useRef(closeAuth);
  const blockedRef = useRef(false);
  closeAuthRef.current = closeAuth;
  const presentedMls = useRef<string | null>(null);
  const normalizedMls = normalizeListingAccessMls(mlsNumber);
  const authenticated = signedIn || status === "authenticated";
  const ready = signedIn || status !== "loading";
  const syntheticDemo = isSyntheticDemoListing({ mlsNumber });
  const blocked = ready && !authenticated && !syntheticDemo;

  blockedRef.current = blocked;

  useEffect(() => {
    if (!blocked) return;
    return acquireScrollLock();
  }, [blocked]);

  useEffect(() => {
    return () => {
      if (blockedRef.current) closeAuthRef.current();
    };
  }, []);

  useLayoutEffect(() => {
    if (!blocked || !normalizedMls) return;
    syncViewListingGate({
      blocked: true,
      mlsNumber: normalizedMls,
      callbackPath,
      host: window.location.hostname,
      now: Date.now(),
      store: browserCaptureIntentStore(),
    });
    if (
      !shouldReportRegistrationGateShown({
        blocked,
        normalizedMls,
        alreadyPresentedMls: presentedMls.current,
      })
    ) {
      return;
    }
    presentedMls.current = normalizedMls;
    reportFunnelEvent({
      eventName: "registration_gate_shown",
      mlsNumber: normalizedMls,
      meta: { source: "listing_access_gate", pathClass: "listing_detail" },
    });
    openAuth({
      mode: "sign-up",
      callbackUrl: callbackPath,
      intent: "VIEW_LISTING",
    });
  }, [blocked, normalizedMls, callbackPath, openAuth]);

  return (
    <>
      <div className="listing-detail-type" inert={blocked ? true : undefined}>
        {children}
      </div>
      {blocked ? (
        <button
          type="button"
          className="fixed inset-0 z-[95] flex items-end justify-center bg-ink/25 px-4 py-8 sm:items-center"
          aria-label="Continue to view this listing"
          onClick={() =>
            openAuth({
              mode: "sign-up",
              callbackUrl: callbackPath,
              intent: "VIEW_LISTING",
            })
          }
        />
      ) : null}
    </>
  );
}
