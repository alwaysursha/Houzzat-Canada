"use client";

import { useEffect, useMemo, useState } from "react";

type TechnicalSupportBannerProps = {
  workspaceName: string;
  readOnly: boolean;
  expiresAt: string;
  grants: string[];
};

function remainingLabel(expiresAt: string, now: number) {
  const ms = new Date(expiresAt).getTime() - now;
  if (ms <= 0) return "Expired";
  const minutes = Math.floor(ms / 60000);
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  if (hours > 0) return `${hours}h ${rest}m remaining`;
  return `${Math.max(rest, 1)}m remaining`;
}

export function TechnicalSupportBanner({
  workspaceName,
  readOnly,
  expiresAt,
  grants,
}: TechnicalSupportBannerProps) {
  const [now, setNow] = useState(() => Date.now());
  const [pending, setPending] = useState(false);

  useEffect(() => {
    document.body.dataset.technicalSupport = "1";
    document.body.dataset.technicalReadonly = readOnly ? "true" : "false";
    const timer = window.setInterval(() => setNow(Date.now()), 30_000);
    return () => {
      window.clearInterval(timer);
      delete document.body.dataset.technicalSupport;
      delete document.body.dataset.technicalReadonly;
    };
  }, [readOnly]);

  const remaining = useMemo(
    () => remainingLabel(expiresAt, now),
    [expiresAt, now],
  );

  async function exitSession() {
    if (pending) return;
    setPending(true);
    try {
      const res = await fetch("/api/technical/exit", { method: "POST" });
      const body = (await res.json().catch(() => null)) as {
        redirectTo?: string;
      } | null;
      window.location.href = body?.redirectTo ?? "/pro/sign-in";
    } catch {
      setPending(false);
    }
  }

  return (
    <div className="sticky top-0 z-[80] border-b border-amber-300 bg-amber-100 px-3 py-2 text-amber-950 shadow-sm">
      <div className="mx-auto flex max-w-[1600px] flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <p className="text-sm font-semibold">
            Technical Support Mode — {workspaceName}
          </p>
          <p className="text-xs">
            {readOnly
              ? "Read-only"
              : `Elevated: ${grants.join(", ") || "authorized actions"}`}
            {" · "}
            {remaining}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <a
            href="https://app.houzzatpro.com/pro/technical"
            className="rounded-lg border border-amber-400 bg-white px-3 py-1.5 text-xs font-medium"
          >
            Switch workspace
          </a>
          <button
            type="button"
            onClick={() => void exitSession()}
            className="rounded-lg bg-amber-950 px-3 py-1.5 text-xs font-medium text-amber-50 disabled:opacity-60"
            disabled={pending}
          >
            Exit technical session
          </button>
        </div>
      </div>
    </div>
  );
}
