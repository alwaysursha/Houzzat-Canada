"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { isPublicEmailDestination } from "@/lib/auth/email-access-constants";
import { safeInternalCallbackUrl } from "@/lib/auth/safe-callback-url";

export function EmailAccessConfirm({ nextPath }: { nextPath: string }) {
  const router = useRouter();
  const destination = safeInternalCallbackUrl(nextPath, "/");
  const [pending, setPending] = useState(false);

  async function continueAccess() {
    setPending(true);
    const response = await fetch("/api/auth/email-access/redeem", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ next: destination }),
    });
    if (response.ok) {
      router.replace(destination);
      router.refresh();
      return;
    }
    if (isPublicEmailDestination(destination)) {
      router.replace(destination);
      return;
    }
    const signIn = new URL("/auth/sign-in", window.location.origin);
    signIn.searchParams.set("callbackUrl", destination);
    signIn.searchParams.set("notice", "expired");
    router.replace(`${signIn.pathname}${signIn.search}`);
  }

  return (
    <div className="mx-auto flex min-h-[50vh] w-full max-w-md flex-col justify-center px-4 py-12">
      <h1 className="text-2xl font-semibold text-ink">Continue</h1>
      <p className="mt-2 text-sm text-ink/70">
        Open the page from your email on this website. This step keeps the link
        from being used automatically.
      </p>
      <Button
        type="button"
        className="mt-6 w-full"
        disabled={pending}
        onClick={() => {
          void continueAccess();
        }}
      >
        {pending ? "Continuing…" : "Continue"}
      </Button>
    </div>
  );
}
