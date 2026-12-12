"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { Bookmark } from "lucide-react";
import { useAuthModal } from "@/components/auth/AuthModalProvider";
import { useClientToolsVerification } from "@/components/auth/ClientToolsVerificationProvider";
import { browserCaptureIntentStore } from "@/components/auth/capture-intent-browser";
import { useSiteAlert } from "@/components/feedback/SiteAlertProvider";
import { UpdateSavedSearchDialog } from "@/components/listings/UpdateSavedSearchDialog";
import { Button } from "@/components/ui/button";
import {
  openGuestSaveSearchIntent,
  clearPendingSaveSearchContinuation,
  clearSavedSearchConfirm,
  readSavedSearchConfirm,
  reportSaveSearchContinuationIfPending,
  findMatchingSavedSearch,
  retainSaveSearchIntentHandler,
  SAVED_SEARCH_NEEDS_CONFIRM_EVENT,
  withSaveAsNewCaptureFlag,
} from "@/lib/auth/save-search-intent";
import {
  saveAsNewSearch,
  savePrimarySearch,
} from "@/lib/listings/save-primary-search";
import {
  savedSearchDisplayNameFromQuery,
} from "@/lib/listings/saved-search-query";
import { SITE_MESSAGES } from "@/lib/site-messages";
import { cn } from "@/lib/utils";

type SavedSearchItem = {
  id: string;
  name: string;
  query: Record<string, unknown>;
  isPrimary?: boolean;
};

export function SaveSearchButton({
  query,
  signedIn,
  callbackPath,
  className,
  label = "Save Search",
  /** Prefer “Save as new” confirm copy (never silently overwrite a saved row). */
  saveAsNew = false,
}: {
  query: Record<string, unknown>;
  signedIn: boolean;
  /** Full search URL, including the query string. */
  callbackPath: string;
  className?: string;
  /** Button label (dropdown uses “Save as new”). */
  label?: string;
  saveAsNew?: boolean;
}) {
  const { openAuth } = useAuthModal();
  const { openClientToolsVerification } = useClientToolsVerification();
  const { toast } = useSiteAlert();
  const [savedItems, setSavedItems] = useState<SavedSearchItem[] | null>(null);
  const [pending, setPending] = useState(false);
  const [confirmOpen, setConfirmOpen] = useState(readSavedSearchConfirm);

  const currentMatch = useMemo(
    () => (savedItems ? findMatchingSavedSearch(savedItems, query) : null),
    [query, savedItems],
  );
  const alreadySaved = currentMatch != null;

  const refreshSavedItems = useCallback(async () => {
    if (!signedIn) {
      setSavedItems(null);
      return;
    }
    const res = await fetch("/api/saved-searches");
    if (res.status === 401) {
      setSavedItems(null);
      return;
    }
    if (!res.ok) {
      setSavedItems([]);
      return;
    }
    const data = (await res.json()) as { items?: SavedSearchItem[] };
    setSavedItems(data.items ?? []);
  }, [signedIn]);

  useEffect(() => {
    void refreshSavedItems();
  }, [refreshSavedItems]);

  useEffect(() => {
    function onChanged() {
      void refreshSavedItems();
    }
    window.addEventListener("houzzat:saved-searches-changed", onChanged);
    return () =>
      window.removeEventListener("houzzat:saved-searches-changed", onChanged);
  }, [refreshSavedItems]);

  useEffect(() => {
    if (readSavedSearchConfirm()) setConfirmOpen(true);
  }, []);

  useEffect(() => {
    function onNeedsConfirm() {
      setConfirmOpen(true);
    }
    window.addEventListener(SAVED_SEARCH_NEEDS_CONFIRM_EVENT, onNeedsConfirm);
    return () =>
      window.removeEventListener(
        SAVED_SEARCH_NEEDS_CONFIRM_EVENT,
        onNeedsConfirm,
      );
  }, []);

  useEffect(() => {
    return retainSaveSearchIntentHandler({
      onSaved: () => {
        toast({
          message: "Search saved to your buyer profile.",
          tone: "success",
        });
      },
      onFailed: () => {
        toast({
          message: SITE_MESSAGES.genericErrorToast,
          tone: "error",
        });
      },
      onVerification: () => {
        openClientToolsVerification({ callbackUrl: callbackPath });
      },
    });
  }, [toast, openClientToolsVerification, callbackPath]);

  async function persist(confirmReplace: boolean) {
    if (alreadySaved) return;
    if (!signedIn) {
      const guestCallback = saveAsNew
        ? withSaveAsNewCaptureFlag(callbackPath)
        : callbackPath;
      const opened = openGuestSaveSearchIntent({
        callbackPath: guestCallback,
        host: window.location.hostname,
        now: Date.now(),
        store: browserCaptureIntentStore(),
        openAuth,
      });
      if (!opened.ok) {
        openAuth({ mode: "sign-in", callbackUrl: guestCallback });
      }
      return;
    }
    const listed = await fetch("/api/saved-searches");
    if (listed.ok) {
      const data = (await listed.json()) as { items?: SavedSearchItem[] };
      const items = data.items ?? [];
      setSavedItems(items);
      if (findMatchingSavedSearch(items, query)) return;
    }
    setPending(true);
    const name = savedSearchDisplayNameFromQuery(query);
    // Save as new: always create a separate row; never touch Primary / homepage.
    const outcome = saveAsNew
      ? await saveAsNewSearch({ name, query })
      : await savePrimarySearch({
          name,
          query,
          confirmReplace,
        });
    setPending(false);

    if (outcome.status === "auth") {
      openAuth({ mode: "sign-in", callbackUrl: callbackPath });
      return;
    }
    if (outcome.status === "needs_confirm") {
      setConfirmOpen(true);
      return;
    }
    if (outcome.status === "error") {
      // Leave resume-continuation pending so a retry after confirm can still count.
      toast({
        message: outcome.message || SITE_MESSAGES.genericErrorToast,
        tone: "error",
      });
      return;
    }

    await refreshSavedItems();
    // Only fires when confirm originated from capture-intent resume (session flag).
    reportSaveSearchContinuationIfPending();
    clearSavedSearchConfirm();
    setConfirmOpen(false);
    toast({
      message: saveAsNew
        ? "New search saved. Previous Primary left unchanged."
        : confirmReplace
          ? "Primary search updated. Previous search kept as secondary."
          : "Search saved to your buyer profile.",
      tone: "success",
    });
  }

  return (
    <>
      <Button
        type="button"
        variant={alreadySaved ? "secondary" : "default"}
        size="sm"
        disabled={pending}
        aria-pressed={alreadySaved}
        title={
          alreadySaved
            ? "This search is already saved"
            : saveAsNew
              ? "Save as a new search (does not overwrite existing)"
              : "Save this search to your buyer profile"
        }
        onClick={() => void persist(false)}
        className={cn(
          "h-9 rounded-full px-3",
          alreadySaved && "border-canopy/40 bg-canopy/10 text-canopy hover:bg-canopy/15",
          className,
        )}
      >
        {alreadySaved ? (
          <Bookmark className="size-3.5 fill-current" aria-hidden />
        ) : null}
        {pending ? "Saving…" : alreadySaved ? "Saved Search" : label}
      </Button>
      <UpdateSavedSearchDialog
        open={confirmOpen}
        pending={pending}
        saveAsNew={saveAsNew}
        onCancel={() => {
          clearPendingSaveSearchContinuation();
          clearSavedSearchConfirm();
          setConfirmOpen(false);
        }}
        onConfirm={() => void persist(true)}
      />
    </>
  );
}
