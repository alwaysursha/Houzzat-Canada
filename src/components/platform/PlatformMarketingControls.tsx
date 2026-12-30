"use client";

import { useEffect, useState } from "react";
import { PlatformPanel } from "@/components/platform/PlatformUi";

type Control = {
  enabled: boolean;
  paused: boolean;
  eligible: boolean;
  globalPaused: boolean;
};

export function PlatformMarketingControls({ workspaceId }: { workspaceId: string }) {
  const [control, setControl] = useState<Control | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  async function load() {
    const response = await fetch(
      `/api/platform/v1/workspaces/${encodeURIComponent(workspaceId)}/marketing`,
    );
    const body = (await response.json()) as { ok?: boolean; data?: Control; message?: string };
    if (body.ok && body.data) setControl(body.data);
    else setError(body.message ?? "Unable to load marketing controls");
  }

  useEffect(() => {
    void load();
  }, [workspaceId]);

  async function save(patch: { paused?: boolean; enabled?: boolean }) {
    setPending(true);
    setError(null);
    const response = await fetch(
      `/api/platform/v1/workspaces/${encodeURIComponent(workspaceId)}/marketing`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(patch),
      },
    );
    setPending(false);
    if (!response.ok) {
      setError("Unable to update marketing controls");
      return;
    }
    await load();
  }

  return (
    <PlatformPanel title="Marketing Centre">
      <p className="text-sm text-slate-400">
        Eligible workspaces can open Marketing Centre. Campaigns stay inactive
        until an agent activates them. Pause stops outbound drips immediately.
      </p>
      {error ? <p className="mt-2 text-sm text-rose-300">{error}</p> : null}
      {control ? (
        <div className="mt-3 flex flex-wrap gap-2">
          <button
            type="button"
            disabled={pending}
            onClick={() => void save({ paused: !control.paused })}
            className="rounded-lg bg-slate-100 px-3 py-2 text-sm font-semibold text-slate-900"
          >
            {control.paused ? "Resume workspace" : "Pause workspace"}
          </button>
          <button
            type="button"
            disabled={pending}
            onClick={() => void save({ enabled: !control.enabled })}
            className="rounded-lg border border-slate-600 px-3 py-2 text-sm text-slate-100"
          >
            {control.enabled ? "Disable Marketing Centre" : "Enable Marketing Centre"}
          </button>
          <p className="w-full text-xs text-slate-400">
            {control.eligible ? "Eligible" : "Not eligible"} ·{" "}
            {control.enabled ? "Enabled" : "Disabled"} ·{" "}
            {control.paused ? "Paused" : "Sending allowed"}
            {control.globalPaused ? " · Global pause on" : ""}
          </p>
        </div>
      ) : null}
    </PlatformPanel>
  );
}
