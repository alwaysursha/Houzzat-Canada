"use client";

import { useEffect, useState } from "react";
import { PlatformPanel } from "@/components/platform/PlatformUi";
import {
  LISTING_INVENTORY_MODES,
  type ListingInventoryMode,
} from "@/lib/listings/demo/policy";

type Envelope<T> = { ok: true; data: T } | { ok: false; message: string };

const MODE_COPY: Record<ListingInventoryMode, { label: string; detail: string }> = {
  NONE: {
    label: "No MLS Inventory",
    detail: "Public pages stay on the existing entitlement rules. No demonstration inventory is added.",
  },
  DEMO: {
    label: "Demo Inventory",
    detail: "This workspace website shows the shared demonstration catalog on its own domain. Sample listings stay out of search indexes, customer leads, and the live MLS.",
  },
  LIVE_MLS: {
    label: "Live MLS Inventory",
    detail: "Uses this workspace's own verified membership and active connection. It does not copy another workspace's credentials.",
  },
};

export function PlatformListingInventory({ workspaceId }: { workspaceId: string }) {
  const [mode, setMode] = useState<ListingInventoryMode>("NONE");
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      const response = await fetch(
        `/api/platform/v1/workspaces/${encodeURIComponent(workspaceId)}/listing-inventory`,
      );
      const body = (await response.json()) as Envelope<{ mode: ListingInventoryMode }>;
      if (cancelled) return;
      if (body.ok) setMode(body.data.mode);
      else setError(body.message);
    })();
    return () => {
      cancelled = true;
    };
  }, [workspaceId]);

  async function save() {
    setPending(true);
    setMessage(null);
    setError(null);
    const response = await fetch(
      `/api/platform/v1/workspaces/${encodeURIComponent(workspaceId)}/listing-inventory`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ mode }),
      },
    );
    const body = (await response.json()) as Envelope<{ mode: ListingInventoryMode }>;
    setPending(false);
    if (!body.ok) {
      setError(body.message);
      return;
    }
    setMode(body.data.mode);
    setMessage(
      body.data.mode === "DEMO"
        ? "Inventory mode is Demo Inventory. This workspace website shows the sample listings on the next request."
        : `Inventory mode is ${MODE_COPY[body.data.mode].label}. This workspace website uses it on the next request.`,
    );
  }

  return (
    <PlatformPanel title="Listing Inventory">
      <fieldset className="space-y-3">
        <legend className="text-xs uppercase tracking-wide text-slate-500">Inventory mode</legend>
        {LISTING_INVENTORY_MODES.map((value) => (
          <label key={value} className="flex gap-3 text-sm text-slate-200">
            <input
              type="radio"
              name="listing-inventory-mode"
              value={value}
              checked={mode === value}
              onChange={() => setMode(value)}
              className="mt-1"
            />
            <span>
              <span className="font-medium">{MODE_COPY[value].label}</span>
              <span className="mt-0.5 block text-xs text-slate-400">{MODE_COPY[value].detail}</span>
            </span>
          </label>
        ))}
      </fieldset>
      <div className="mt-4 flex flex-wrap gap-2">
        <button
          type="button"
          onClick={() => void save()}
          disabled={pending}
          className="rounded-md bg-white px-3 py-1.5 text-sm font-medium text-slate-950 disabled:opacity-60"
        >
          {pending ? "Saving…" : "Save inventory mode"}
        </button>
      </div>
      {message ? <p className="mt-3 text-sm text-emerald-300">{message}</p> : null}
      {error ? <p className="mt-3 text-sm text-amber-200">{error}</p> : null}
    </PlatformPanel>
  );
}
