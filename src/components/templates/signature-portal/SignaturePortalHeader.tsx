"use client";

import Link from "next/link";
import { useState } from "react";
import { Menu, X } from "lucide-react";
import type { SignaturePortalView } from "@/lib/tenancy/templates/resolve-signature-portal-view";

const NAV = [
  { label: "Buy", href: "/search?transactionType=SALE&status=ACTIVE" },
  { label: "Lease", href: "/search?transactionType=LEASE" },
  { label: "Sold", href: "/search?status=SOLD" },
  { label: "Market Insights", href: "/#market-insights" },
] as const;

export function SignaturePortalHeader({ view }: { view: SignaturePortalView }) {
  const [open, setOpen] = useState(false);

  return (
    <header className="sticky top-0 z-40 border-b border-[#DADCE0] bg-[#F7F5F2]/95 backdrop-blur-md">
      <div className="mx-auto flex max-w-[1600px] items-center justify-between gap-4 px-4 py-3 sm:px-6 lg:px-8">
        <Link href="/" className="flex min-w-0 items-center gap-2.5">
          {view.logoUrl ? (
            // eslint-disable-next-line @next/next/no-img-element -- workspace logo URL
            <img
              src={view.logoUrl}
              alt=""
              className="h-9 w-9 shrink-0 object-contain"
            />
          ) : null}
          <span className="truncate font-[family-name:var(--sp-font-head)] text-sm font-semibold uppercase tracking-[0.22em] text-[#142B42]">
            {view.name}
          </span>
        </Link>

        <nav className="hidden items-center gap-1 md:flex" aria-label="Primary">
          {NAV.map((item) => (
            <Link
              key={item.href}
              href={item.href}
              className="rounded-lg px-3 py-2 text-sm font-medium text-[#101B2D] hover:bg-white focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#142B42]"
            >
              {item.label}
            </Link>
          ))}
        </nav>

        <div className="flex items-center gap-2">
          <Link
            href="/auth/sign-in?callbackUrl=/"
            className="rounded-full border border-[#DADCE0] bg-white px-3 py-1.5 text-sm font-medium text-[#142B42] hover:border-[#142B42] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#142B42]"
          >
            Sign in
          </Link>
          <button
            type="button"
            className="inline-flex size-10 items-center justify-center rounded-lg border border-[#DADCE0] bg-white md:hidden"
            aria-expanded={open}
            aria-controls="signature-portal-nav"
            onClick={() => setOpen((value) => !value)}
          >
            {open ? <X className="size-4" /> : <Menu className="size-4" />}
            <span className="sr-only">{open ? "Close menu" : "Open menu"}</span>
          </button>
        </div>
      </div>
      {open ? (
        <nav
          id="signature-portal-nav"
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
          <Link
            href="/account"
            className="block rounded-lg px-2 py-3 text-base font-medium text-[#142B42]"
            onClick={() => setOpen(false)}
          >
            Account
          </Link>
        </nav>
      ) : null}
    </header>
  );
}
