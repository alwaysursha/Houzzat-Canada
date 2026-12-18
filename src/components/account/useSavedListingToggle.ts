"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useSession } from "next-auth/react";
import { useAuthModal } from "@/components/auth/AuthModalProvider";
import { browserCaptureIntentStore } from "@/components/auth/capture-intent-browser";
import { useClientToolsVerification } from "@/components/auth/ClientToolsVerificationProvider";
import { useSavedListingsStatus } from "@/components/account/SavedListingsProvider";
import { useSiteAlert } from "@/components/feedback/SiteAlertProvider";
import { useListingAccountChrome } from "@/components/listings/ListingAccountChromeProvider";
import { useClientAccess } from "@/hooks/use-client-access";
import { customerAccessDenialFromBody } from "@/lib/account/customer-access-error";
import { notifySavedListingsChanged } from "@/lib/account/saved-listings-sync";
import {
  openGuestSaveListingIntent,
  retainSaveListingIntentHandler,
} from "@/lib/auth/save-listing-intent";
import { flyHeartToSaved } from "@/lib/fly-to-saved";
import { openSyntheticDemoSignInPreview } from "@/lib/listings/demo/auth-preview-client";
import { isSyntheticDemoListing } from "@/lib/listings/demo/policy";
import { SITE_MESSAGES } from "@/lib/site-messages";

function normalizeMls(mlsNumber: string): string {
  return mlsNumber.trim().toUpperCase();
}

/**
 * Single Save/Unsave mutation path for chrome, sticky bar, cards, etc.
 * Source of truth: SavedListingsProvider (Neon via /api/saved-listings).
 */
export function useSavedListingToggle({
  mlsNumber: mlsNumberRaw,
  authCallbackUrl,
  initiallySaved = false,
}: {
  mlsNumber: string;
  authCallbackUrl?: string;
  initiallySaved?: boolean;
}) {
  const mlsNumber = normalizeMls(mlsNumberRaw);
  const { status } = useSession();
  const signedIn = status === "authenticated";
  const sessionLoading = status === "loading";
  const savedStatus = useSavedListingsStatus();
  const chrome = useListingAccountChrome();
  const { openAuth } = useAuthModal();
  const { openClientToolsVerification } = useClientToolsVerification();
  const access = useClientAccess();
  const { toast } = useSiteAlert();
  const [pending, setPending] = useState(false);
  const pendingRef = useRef(false);
  const callbackUrl = authCallbackUrl ?? `/listing/${mlsNumber}`;

  useEffect(() => {
    return retainSaveListingIntentHandler(
      () => {
        toast({
          message: SITE_MESSAGES.saveAddedToast,
          tone: "success",
        });
      },
      () => {
        openClientToolsVerification({ callbackUrl });
      },
    );
  }, [toast, openClientToolsVerification, callbackUrl]);

  const providerReady = Boolean(savedStatus?.ready);
  const chromeReady = chrome.active && chrome.loaded;

  /** Prefer provider; fall back to per-listing chrome while provider hydrates. */
  const saved = useMemo(() => {
    if (!signedIn) return false;
    if (providerReady) return savedStatus!.isSaved(mlsNumber);
    if (chromeReady) return chrome.saved;
    return initiallySaved;
  }, [
    signedIn,
    providerReady,
    savedStatus,
    mlsNumber,
    chromeReady,
    chrome.saved,
    initiallySaved,
  ]);

  /**
   * Guests are ready immediately. Signed-in: wait for provider or chrome so we
   * do not accept a tap against a false "unsaved" while hydration is in flight.
   */
  const ready = !signedIn
    ? true
    : sessionLoading
      ? false
      : providerReady || chromeReady;

  const toggle = useCallback(
    async (options?: { flyFrom?: HTMLElement | null }) => {
      if (pendingRef.current) return;
      if (!mlsNumber) return;

      if (sessionLoading) return;

      if (!signedIn) {
        const opened = openGuestSaveListingIntent({
          mlsNumber,
          callbackPath: callbackUrl,
          host: window.location.hostname,
          now: Date.now(),
          store: browserCaptureIntentStore(),
          openAuth,
        });
        if (!opened.ok) {
          await openSyntheticDemoSignInPreview({
            mlsNumber,
            callbackUrl,
            openAuth,
          });
        }
        return;
      }

      if (isSyntheticDemoListing({ mlsNumber })) return;

      if (access.needsEmailVerification) {
        openClientToolsVerification({ callbackUrl });
        return;
      }

      if (!providerReady && !chromeReady) return;

      const next = !saved;
      pendingRef.current = true;
      setPending(true);
      savedStatus?.setSavedState(mlsNumber, next);

      try {
        const res = await fetch("/api/saved-listings", {
          method: next ? "POST" : "DELETE",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ mlsNumber }),
          credentials: "same-origin",
        });

        if (!res.ok) {
          savedStatus?.setSavedState(mlsNumber, !next);
          let data: unknown = null;
          try {
            data = await res.json();
          } catch {
            data = null;
          }
          const denial = customerAccessDenialFromBody(res.status, data);

          if (denial.requiresAuth) {
            openAuth({ mode: "sign-in", callbackUrl });
            return;
          }
          if (denial.requiresEmailVerification || res.status === 403) {
            openClientToolsVerification({ callbackUrl });
            return;
          }
          toast({ message: SITE_MESSAGES.genericErrorToast, tone: "error" });
          return;
        }

        // Persist notify immediately so Account/provider refresh does not wait
        // on the optional fly animation (which can be cancelled on navigate).
        notifySavedListingsChanged();

        toast({
          message: next
            ? SITE_MESSAGES.saveAddedToast
            : SITE_MESSAGES.saveRemovedToast,
          tone: next ? "success" : "info",
        });

        if (next && options?.flyFrom) {
          flyHeartToSaved(options.flyFrom, { skipNotify: true });
        }
      } catch {
        savedStatus?.setSavedState(mlsNumber, !next);
        toast({ message: SITE_MESSAGES.genericErrorToast, tone: "error" });
      } finally {
        pendingRef.current = false;
        setPending(false);
      }
    },
    [
      mlsNumber,
      sessionLoading,
      signedIn,
      providerReady,
      chromeReady,
      saved,
      savedStatus,
      openAuth,
      openClientToolsVerification,
      access.needsEmailVerification,
      callbackUrl,
      toast,
    ],
  );

  return {
    saved,
    pending,
    ready,
    signedIn,
    sessionLoading,
    toggle,
  };
}
