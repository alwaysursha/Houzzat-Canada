"use client";

import { useEffect, useRef } from "react";
import { getSession } from "next-auth/react";
import { useRouter, useSearchParams } from "next/navigation";
import {
  useAuthModal,
  type AuthMode,
} from "@/components/auth/AuthModalProvider";
import { performHardSignOut } from "@/lib/auth/hard-sign-out";
import { isCmaStagingHostname } from "@/lib/staging/isolation";

function safeCallbackPath(callbackUrl: string | null) {
  if (
    !callbackUrl ||
    !callbackUrl.startsWith("/") ||
    callbackUrl.startsWith("//")
  ) {
    return "/account";
  }
  if (callbackUrl.startsWith("/auth")) {
    return "/account";
  }
  return callbackUrl;
}

function backgroundPath(callbackUrl: string | null) {
  if (isCmaStagingHostname(window.location.hostname)) {
    return `${window.location.pathname}${window.location.search}`;
  }
  const target = safeCallbackPath(callbackUrl);
  if (
    target.startsWith("/account") ||
    target.startsWith("/admin") ||
    target.startsWith("/agent")
  ) {
    return "/";
  }
  return target;
}

/** Opens the central auth modal, then returns the user to the app shell. */
export function AuthRouteBridge({ mode }: { mode: AuthMode }) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { openAuth } = useAuthModal();
  const opened = useRef(false);

  useEffect(() => {
    if (opened.current) return;
    opened.current = true;
    const callbackUrl = searchParams.get("callbackUrl");

    void (async () => {
      const session = await getSession();
      if (session?.user) {
        // Cookie can look valid while JWT `sub` points at a deleted user row
        // after a DB switch. Confirm the account still resolves before skipping
        // the modal — otherwise we bounce /account ↔ /auth/sign-in forever.
        const me = await fetch("/api/me", { cache: "no-store" }).catch(
          () => null,
        );
        if (me?.ok) {
          router.replace(safeCallbackPath(callbackUrl));
          router.refresh();
          return;
        }
        // Stale JWT after DB rebuild — hard-clear cookies on Workers / WebView.
        await performHardSignOut();
        return;
      }
      const notice =
        searchParams.get("notice") === "expired"
          ? "That secure link expired or was already used. Continue with your email and mobile number to open the page."
          : null;
      openAuth({ mode, callbackUrl, notice });
      router.replace(backgroundPath(callbackUrl));
    })();
  }, [mode, openAuth, router, searchParams]);

  return (
    <div className="flex min-h-[50vh] items-center justify-center px-4 text-sm text-ink/50">
      Opening {mode === "sign-in" ? "sign in" : "sign up"}…
    </div>
  );
}
