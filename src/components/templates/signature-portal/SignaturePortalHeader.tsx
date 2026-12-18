"use client";

import Link from "next/link";
import { useEffect, useId, useState } from "react";
import { usePathname } from "next/navigation";
import { useSession } from "next-auth/react";
import { Menu, X } from "lucide-react";
import { AuthOpenButton } from "@/components/auth/AuthOpenButton";
import { SignaturePortalBrandLockup } from "@/components/templates/signature-portal/SignaturePortalBrandLockup";
import { SignaturePortalHeroSearch } from "@/components/templates/signature-portal/SignaturePortalHeroSearch";
import type { SignaturePortalView } from "@/lib/tenancy/templates/resolve-signature-portal-view";
import { signaturePortalLogoDisplaySrc } from "@/lib/tenancy/templates/signature-portal-logo";
import { cn } from "@/lib/utils";

const NAV = [
  { label: "Buy", href: "/search?transactionType=SALE&status=ACTIVE" },
  { label: "Lease", href: "/search?transactionType=LEASE" },
  { label: "Sold", href: "/search?status=SOLD" },
  { label: "Market Insights", href: "/#market-insights" },
] as const;

const signInClass =
  "rounded-full border border-[#DADCE0] bg-white px-3 py-1.5 text-sm font-medium text-[#142B42] hover:border-[#142B42] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#142B42]";

/**
 * Homepage only: reveal header search after the hero scrolls away.
 * Same thresholds and hysteresis as the Houzzat.com header, so iOS Safari
 * does not flicker when the fixed search chrome appears.
 */
function useHomeHeroSearchVisible() {
  const pathname = usePathname();
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    if (pathname !== "/") {
      setVisible(false);
      return;
    }

    const SHOW_AT = 96;
    const HIDE_AT = 168;
    let frame = 0;
    let cancelled = false;

    function readVisible(prev: boolean): boolean {
      const hero = document.getElementById("home-hero");
      if (!hero) return false;
      const bottom = hero.getBoundingClientRect().bottom;
      if (!prev) return bottom <= SHOW_AT;
      return bottom < HIDE_AT;
    }

    function update() {
      frame = 0;
      if (cancelled) return;
      setVisible((prev) => {
        const next = readVisible(prev);
        return next === prev ? prev : next;
      });
    }

    function onScrollOrResize() {
      if (frame) return;
      frame = window.requestAnimationFrame(update);
    }

    update();
    window.addEventListener("scroll", onScrollOrResize, { passive: true });
    window.addEventListener("resize", onScrollOrResize);
    window.visualViewport?.addEventListener("resize", onScrollOrResize);
    window.visualViewport?.addEventListener("scroll", onScrollOrResize);

    let attempts = 0;
    function waitForHero() {
      if (cancelled) return;
      if (document.getElementById("home-hero")) {
        update();
        return;
      }
      attempts += 1;
      if (attempts < 120) window.requestAnimationFrame(waitForHero);
    }
    waitForHero();

    return () => {
      cancelled = true;
      if (frame) window.cancelAnimationFrame(frame);
      window.removeEventListener("scroll", onScrollOrResize);
      window.removeEventListener("resize", onScrollOrResize);
      window.visualViewport?.removeEventListener("resize", onScrollOrResize);
      window.visualViewport?.removeEventListener("scroll", onScrollOrResize);
    };
  }, [pathname]);

  return visible;
}

export function SignaturePortalHeader({ view }: { view: SignaturePortalView }) {
  const [open, setOpen] = useState(false);
  const [headerHeight, setHeaderHeight] = useState(64);
  const { status } = useSession();
  const pathname = usePathname();
  const signedIn = status === "authenticated";
  const visible = useHomeHeroSearchVisible();
  const menuId = useId();

  useEffect(() => {
    setOpen(false);
  }, [pathname]);

  useEffect(() => {
    const node = document.getElementById("signature-portal-header");
    if (!node) return;
    const measure = () => {
      setHeaderHeight(Math.round(node.getBoundingClientRect().height));
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(node);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    const root = document.documentElement;
    function syncStack() {
      const mobile = window.matchMedia("(max-width: 767px)").matches;
      const searchBar = mobile && visible ? 60 : 0;
      root.style.setProperty(
        "--site-header-stack",
        `calc(${headerHeight + searchBar}px + env(safe-area-inset-top, 0px))`,
      );
      root.dataset.mobileSearchVisible = mobile && visible ? "1" : "0";
    }
    syncStack();
    const mq = window.matchMedia("(max-width: 767px)");
    mq.addEventListener("change", syncStack);
    return () => {
      mq.removeEventListener("change", syncStack);
      root.style.setProperty("--site-header-stack", "4rem");
      root.dataset.mobileSearchVisible = "0";
    };
  }, [headerHeight, visible]);

  return (
    <>
      <header
        id="signature-portal-header"
        className="sticky top-0 z-40 border-b border-[#DADCE0] bg-[#F7F5F2]/95 backdrop-blur-md"
      >
        <div className="mx-auto flex max-w-[1600px] items-center gap-3 px-4 py-3 sm:px-6 lg:px-8">
          <Link href="/" className="flex shrink-0 items-center">
            <SignaturePortalBrandLockup
              name={view.name}
              logoUrl={view.logoUrl}
              displaySrc={signaturePortalLogoDisplaySrc(view.logoUrl, view.brandingVersion)}
              variant="header"
            />
          </Link>

          <div
            className={cn(
              "hidden min-w-0 max-w-2xl flex-1 transition-[max-width,opacity,transform] duration-300 ease-out md:block",
              visible
                ? "translate-y-0 opacity-100"
                : "pointer-events-none max-w-0 -translate-y-1 overflow-hidden opacity-0",
            )}
            aria-hidden={!visible}
          >
            <SignaturePortalHeroSearch appearance="header" visible={visible} />
          </div>

          <div className="ml-auto flex min-w-0 shrink-0 items-center gap-2">
            <nav
              className={cn(
                "hidden min-w-0 items-center gap-1 transition-[max-width,opacity,transform] duration-300 ease-out md:flex",
                visible
                  ? "pointer-events-none max-w-0 -translate-y-1 overflow-hidden opacity-0"
                  : "max-w-xl translate-y-0 opacity-100",
              )}
              aria-label="Primary"
              aria-hidden={visible}
            >
              {NAV.map((item) => (
                <Link
                  key={item.href}
                  href={item.href}
                  tabIndex={visible ? -1 : 0}
                  className="whitespace-nowrap rounded-lg px-3 py-2 text-sm font-medium text-[#101B2D] hover:bg-white focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#142B42]"
                >
                  {item.label}
                </Link>
              ))}
            </nav>
            {signedIn ? (
              <Link href="/account" className={signInClass}>
                Account
              </Link>
            ) : (
              <AuthOpenButton mode="sign-in" className={signInClass}>
                Sign in
              </AuthOpenButton>
            )}
            <button
              type="button"
              className="inline-flex size-10 items-center justify-center rounded-lg border border-[#DADCE0] bg-white md:hidden"
              aria-expanded={open}
              aria-controls={menuId}
              onClick={() => setOpen((value) => !value)}
            >
              {open ? <X className="size-4" /> : <Menu className="size-4" />}
              <span className="sr-only">{open ? "Close menu" : "Open menu"}</span>
            </button>
          </div>
        </div>
        {open ? (
          <nav
            id={menuId}
            className="border-t border-[#DADCE0] bg-[#F7F5F2] px-4 py-3 md:hidden"
            aria-label="Mobile"
          >
            {NAV.map((item) => (
              <Link
                key={item.href}
                href={item.href}
                className="block rounded-lg px-2 py-3 text-base font-medium text-[#101B2D]"
                onClick={() => setOpen(false)}
              >
                {item.label}
              </Link>
            ))}
            {signedIn ? (
              <Link
                href="/account"
                className="block rounded-lg px-2 py-3 text-base font-medium text-[#142B42]"
                onClick={() => setOpen(false)}
              >
                Account
              </Link>
            ) : (
              <AuthOpenButton
                mode="sign-in"
                callbackUrl="/account"
                className="block w-full rounded-lg px-2 py-3 text-left text-base font-medium text-[#142B42]"
                onClick={() => setOpen(false)}
              >
                Account
              </AuthOpenButton>
            )}
          </nav>
        ) : null}
      </header>

      <div
        className={cn(
          "fixed inset-x-0 z-[39] border-b border-[#DADCE0] bg-[#F7F5F2] md:hidden",
          "transition-[opacity,transform,visibility] duration-200 ease-out",
          visible
            ? "visible translate-y-0 opacity-100"
            : "pointer-events-none invisible -translate-y-1 opacity-0",
        )}
        style={{ top: `calc(${headerHeight}px + env(safe-area-inset-top, 0px))` }}
        aria-hidden={!visible}
      >
        <div className="px-4 pb-2.5 pt-2 sm:px-6">
          <SignaturePortalHeroSearch appearance="header" visible={visible} />
        </div>
      </div>
    </>
  );
}
