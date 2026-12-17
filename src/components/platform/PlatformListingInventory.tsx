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
    detail: "Public pages and owner preview stay on the existing entitlement rules. No demonstration inventory is added.",
  },
  DEMO: {
    label: "Demo Inventory",
    detail: "Authorized owner preview for this workspace sees the shared demonstration catalog. Public websites, lead notifications, market reports, and the live MLS index do not.",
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

  async function openDemo() {
    setPending(true);
    setMessage(null);
    setError(null);
    const response = await fetch(
      `/api/platform/v1/workspaces/${encodeURIComponent(workspaceId)}/demo-preview`,
      { method: "POST" },
    );
    const body = (await response.json()) as Envelope<{ url: string }>;
    setPending(false);
    if (!body.ok) {
      setError(body.message);
      return;
    }
    window.open(body.data.url, "_blank", "noopener");
    setMessage("Opened the protected preview. It stays authorized while you browse that website. Demo listings appear when Demo Inventory is the saved mode.");
  }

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
    setMessage(`Inventory mode is ${MODE_COPY[body.data.mode].label}. The next preview request uses it.`);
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
        <button
          type="button"
          onClick={() => void openDemo()}
          disabled={pending}
          className="rounded-md border border-slate-600 px-3 py-1.5 text-sm text-slate-100 disabled:opacity-60"
        >
          Open Demo Website
        </button>
      </div>
      {message ? <p className="mt-3 text-sm text-emerald-300">{message}</p> : null}
      {error ? <p className="mt-3 text-sm text-amber-200">{error}</p> : null}
    </PlatformPanel>
  );
}
