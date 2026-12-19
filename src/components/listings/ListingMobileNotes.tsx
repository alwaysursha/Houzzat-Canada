"use client";

import { useEffect, useId, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { PenLine, X } from "lucide-react";
import { ListingNotesPanel } from "@/components/account/ListingNotesPanel";
import {
  SCROLL_FAB_FADE_TRANSITION,
  scrollFabFadeClass,
  useScrollFabVisible,
} from "@/hooks/use-scroll-fab-visible";
import {
  visibleMobileBottomNavRect,
  visualViewportBottom,
} from "@/lib/mobile/visual-viewport-bottom";
import { cn } from "@/lib/utils";

/**
 * Mobile-only: pen control stacked above Scroll to top.
 * Shows/hides with the same scroll threshold + fade as scroll-to-top.
 */
export function ListingMobileNotes({
  mlsNumber,
  signedIn,
  initialBody = "",
  authCallbackUrl,
}: {
  mlsNumber: string;
  signedIn: boolean;
  initialBody?: string;
  authCallbackUrl?: string;
}) {
  const titleId = useId();
  const rootRef = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(false);
  const [mounted, setMounted] = useState(false);
  const [bottomPx, setBottomPx] = useState<number | null>(null);
  const visible = useScrollFabVisible();

  useEffect(() => {
    setMounted(true);
  }, []);

  useEffect(() => {
    function sync() {
      const visualBottom = visualViewportBottom();
      const visualGap = Math.max(0, window.innerHeight - visualBottom);
      const navRect = visibleMobileBottomNavRect();
      const actions = document.querySelector<HTMLElement>(
        "[data-listing-mobile-actions]",
      );
      const actionsRect = actions?.getBoundingClientRect();
      // Stay above the action cluster and the scroll-to-top button.
      if (actionsRect && actionsRect.height > 8) {
        setBottomPx(Math.max(8, window.innerHeight - actionsRect.top + 52));
        return;
      }
      if (navRect) {
        setBottomPx(Math.max(8, window.innerHeight - navRect.top + 120));
        return;
      }
      setBottomPx(visualGap + 120);
    }

    sync();
    const frame = window.requestAnimationFrame(sync);
    const timer = window.setTimeout(sync, 320);
    window.addEventListener("resize", sync);
    window.addEventListener("scroll", sync, { passive: true });
    window.visualViewport?.addEventListener("resize", sync);
    window.visualViewport?.addEventListener("scroll", sync);
    return () => {
      window.cancelAnimationFrame(frame);
      window.clearTimeout(timer);
      window.removeEventListener("resize", sync);
      window.removeEventListener("scroll", sync);
      window.visualViewport?.removeEventListener("resize", sync);
      window.visualViewport?.removeEventListener("scroll", sync);
    };
  }, [visible]);

  useEffect(() => {
    if (!visible) setOpen(false);
  }, [visible]);

  useEffect(() => {
    if (!open) return;

    function onKey(event: KeyboardEvent) {
      if (event.key === "Escape") {
        event.stopPropagation();
        setOpen(false);
      }
    }

    function onPointerDown(event: MouseEvent | TouchEvent) {
      const target = event.target as Node | null;
      if (target && rootRef.current?.contains(target)) return;
      setOpen(false);
    }

    document.addEventListener("keydown", onKey, true);
    document.addEventListener("mousedown", onPointerDown);
    document.addEventListener("touchstart", onPointerDown);
    return () => {
      document.removeEventListener("keydown", onKey, true);
      document.removeEventListener("mousedown", onPointerDown);
      document.removeEventListener("touchstart", onPointerDown);
    };
  }, [open]);

  const panel = (
    <div
      ref={rootRef}
      aria-hidden={!visible}
      className={cn(
        "fixed right-4 z-[80] flex flex-col items-end gap-2 md:hidden sm:right-6",
        // Above the action cluster, mobile menu, footer, and scroll-to-top.
        "bottom-[calc(var(--mobile-bottom-nav,0px)+4.75rem+2.75rem)]",
        SCROLL_FAB_FADE_TRANSITION,
        scrollFabFadeClass(visible),
      )}
      style={bottomPx == null ? undefined : { bottom: bottomPx }}
    >
      {open ? (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby={titleId}
          className={cn(
            "w-[min(calc(100vw-2rem),20rem)] overflow-hidden rounded-2xl",
            "border border-line/80 bg-surface shadow-[0_12px_40px_-12px_rgba(20,32,28,0.35)]",
          )}
        >
          <div className="flex items-center justify-between border-b border-line/70 px-3.5 py-2.5">
            <h2 id={titleId} className="font-display text-base text-ink">
              Your notes
            </h2>
            <button
              type="button"
              onClick={() => setOpen(false)}
              aria-label="Close notes"
              className="rounded-lg p-1.5 text-ink/55 transition hover:bg-mist hover:text-ink"
            >
              <X className="size-4" aria-hidden />
            </button>
          </div>
          <div className="max-h-[min(50vh,22rem)] overflow-y-auto p-3.5">
            <ListingNotesPanel
              mlsNumber={mlsNumber}
              signedIn={signedIn}
              initialBody={initialBody}
              authCallbackUrl={authCallbackUrl}
              embedded
            />
          </div>
        </div>
      ) : null}

      <button
        type="button"
        data-houzzat-listing-coach="notes"
        onClick={() => setOpen((value) => !value)}
        aria-label={open ? "Close notes" : "Open notes"}
        aria-expanded={open}
        tabIndex={visible ? 0 : -1}
        className={cn(
          "flex size-10 items-center justify-center rounded-md border border-canopy/20",
          "bg-surface text-canopy shadow-md transition hover:bg-mist",
          "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-canopy/40",
          open && "border-canopy/40 bg-canopy/5",
        )}
      >
        <PenLine className="size-5" strokeWidth={2.25} aria-hidden />
      </button>
    </div>
  );

  if (mounted) return createPortal(panel, document.body);
  return panel;
}
