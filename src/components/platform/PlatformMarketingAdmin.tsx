"use client";

import { useEffect, useState } from "react";
import {
  PlatformPageHeader,
  PlatformPanel,
} from "@/components/platform/PlatformUi";

type Payload = {
  global: { paused: boolean };
  workspaces: Array<{
    id: string;
    name: string;
    slug: string;
    enabled: boolean;
    paused: boolean;
    campaignCount: number;
  }>;
};

export function PlatformMarketingAdmin() {
  const [payload, setPayload] = useState<Payload | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  async function load() {
    const response = await fetch("/api/platform/v1/marketing");
    const body = (await response.json()) as {
      ok?: boolean;
      data?: Payload;
      message?: string;
    };
    if (body.ok && body.data) setPayload(body.data);
    else setError(body.message ?? "Unable to load marketing controls");
  }

  useEffect(() => {
    void load();
  }, []);

  async function setGlobalPaused(paused: boolean) {
    setPending(true);
    const response = await fetch("/api/platform/v1/marketing", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ paused }),
    });
    setPending(false);
    if (!response.ok) {
      setError("Unable to update global pause");
      return;
    }
    await load();
  }

  return (
    <>
      <PlatformPageHeader
        title="Marketing Centre"
        description="Global emergency pause and workspace availability. Campaigns remain inactive until agents activate them."
      />
      {error ? <p className="mb-4 text-sm text-rose-300">{error}</p> : null}
      <PlatformPanel title="Global pause">
        <p className="text-sm text-slate-300">
          Global pause: {payload?.global.paused ? "On" : "Off"}
        </p>
        <button
          type="button"
          disabled={pending || !payload}
          onClick={() => void setGlobalPaused(!payload?.global.paused)}
          className="mt-3 rounded-lg bg-slate-100 px-3 py-2 text-sm font-semibold text-slate-900"
        >
          {payload?.global.paused ? "Clear global pause" : "Pause all marketing"}
        </button>
      </PlatformPanel>
      <div className="mt-6">
        <PlatformPanel title="Eligible workspaces">
          <ul className="space-y-2 text-sm text-slate-200">
            {(payload?.workspaces ?? []).map((workspace) => (
              <li key={workspace.id}>
                {workspace.name} · {workspace.slug} ·{" "}
                {workspace.enabled ? "enabled" : "disabled"} ·{" "}
                {workspace.paused ? "paused" : "ready"} · {workspace.campaignCount}{" "}
                campaigns
              </li>
            ))}
          </ul>
        </PlatformPanel>
      </div>
    </>
  );
}
