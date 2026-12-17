"use client";

import Link from "next/link";
import { useSession } from "next-auth/react";
import { AuthOpenButton } from "@/components/auth/AuthOpenButton";
import type { SignaturePortalView } from "@/lib/tenancy/templates/resolve-signature-portal-view";

const TOOLS = [
  { title: "Property Watch", body: "Follow a home for price, status, and open-house changes.", href: "/account/watchlist", requiresAuth: true },
  { title: "Area Watch", body: "Stay informed about activity in the areas you care about.", href: "/account/monitors", requiresAuth: true },
  { title: "Route Planner", body: "Build a route across the homes you want to see.", href: "/route-planner", requiresAuth: false },
  { title: "Saved Properties", body: "Return to homes you have saved.", href: "/account/saved", requiresAuth: true },
  { title: "Saved Searches", body: "Keep the searches you want to run again.", href: "/account/searches", requiresAuth: true },
  { title: "Property Alerts", body: "Review alerts from your saved homes and searches.", href: "/account/notifications", requiresAuth: true },
  { title: "Book a Viewing", body: "Request an in-person or virtual viewing.", href: "/contact", requiresAuth: false },
  { title: "Contact Agent", body: "Send a question through this workspace.", href: "/contact", requiresAuth: false },
] as const;

const toolClass =
  "block w-full rounded-xl border border-[#DADCE0] bg-white p-4 text-left shadow-[0_2px_8px_rgb(16_27_45/8%)] hover:border-[#142B42]";

export function SignaturePortalTools({ view }: { view: SignaturePortalView }) {
  const { status } = useSession();
  const signedIn = status === "authenticated";

  return (
    <section aria-labelledby="sp-tools-heading">
      <h2 id="sp-tools-heading" className="font-[family-name:var(--sp-font-head)] text-2xl font-semibold text-[#101B2D]">
        Homeowner tools
      </h2>
      <div className="mt-4 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {TOOLS.map((tool) => {
          const body = (
            <>
              <p className="font-semibold text-[#101B2D]">{tool.title}</p>
              <p className="mt-1 text-sm text-[#5D6873]">{tool.body}</p>
            </>
          );
          if (tool.requiresAuth && !signedIn) {
            return (
              <AuthOpenButton
                key={tool.title}
                mode="sign-in"
                callbackUrl={tool.href}
                className={toolClass}
              >
                {body}
              </AuthOpenButton>
            );
          }
          return (
            <Link key={tool.title} href={tool.href} className={toolClass}>
              {body}
            </Link>
          );
        })}
      </div>
      <div className="mt-6 flex flex-col gap-3 rounded-2xl bg-[#142B42] px-5 py-5 text-white sm:flex-row sm:items-center sm:justify-between">
        <div>
          <p className="font-[family-name:var(--sp-font-head)] text-xl font-semibold">
            Let&apos;s talk real estate in Ontario
          </p>
          <p className="mt-1 text-sm text-white/75">
            Questions about a home or a neighbourhood go to {view.name}.
          </p>
        </div>
        <Link
          href="/contact"
          className="inline-flex h-11 items-center justify-center rounded-lg bg-white px-4 text-sm font-semibold text-[#142B42]"
        >
          Contact {view.name}
        </Link>
      </div>
    </section>
  );
}
