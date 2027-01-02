"use client";

import { useEffect, useState } from "react";
import { PlatformPanel } from "@/components/platform/PlatformUi";

type Payload = {
  global: { paused: boolean; defaultMonthlyLimit: number };
  provider: { configured: boolean; name: string; model: string };
  workspaces: Array<{
    id: string;
    name: string;
    activated: boolean;
    paused: boolean;
    summaryEnabled: boolean;
    messagesEnabled: boolean;
    callPrepEnabled: boolean;
    monthlyLimit: number;
    usedThisMonth: number;
    estimatedCostUsd: number;
  }>;
  totals: { generations: number; estimatedCostUsd: number };
  errors: Array<{ id: string; feature: string; error: string | null }>;
  audit: Array<{ id: string; summary: string; createdAt: string }>;
};

export function PlatformAiSalesAssistantAdmin() {
  const [payload, setPayload] = useState<Payload | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  async function load() {
    const response = await fetch("/api/platform/v1/ai-sales-assistant");
    const body = (await response.json()) as { ok?: boolean; data?: Payload };
    if (!response.ok || !body.data) {
      setError("Unable to load AI Sales Assistant controls");
      return;
    }
    setPayload(body.data);
  }

  useEffect(() => {
    void load();
  }, []);

  async function setPaused(paused: boolean) {
    setPending(true);
    const response = await fetch("/api/platform/v1/ai-sales-assistant", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ paused }),
    });
    setPending(false);
    if (!response.ok) {
      setError("Unable to update emergency disable");
      return;
    }
    await load();
  }

  async function updateWorkspace(
    workspaceId: string,
    patch: Record<string, boolean | number>,
  ) {
    setPending(true);
    const response = await fetch(
      `/api/platform/v1/workspaces/${workspaceId}/ai-sales-assistant`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(patch),
      },
    );
    setPending(false);
    if (!response.ok) {
      setError("Unable to update workspace AI controls");
      return;
    }
    await load();
  }

  return (
    <div className="mt-6">
      <PlatformPanel title="AI Sales Assistant">
        {error ? <p className="mb-2 text-sm text-rose-300">{error}</p> : null}
        <p className="text-sm text-slate-300">
          Emergency disable: {payload?.global.paused ? "On" : "Off"}. New
          workspaces stay inactive until explicitly activated.
        </p>
        <p className="mt-1 text-xs text-slate-400">
          Provider: {payload?.provider.name ?? "template"} ·{" "}
          {payload?.provider.model ?? "template"}
          {payload?.provider.configured
            ? ""
            : " · OPENAI_API_KEY is not set, so grounded templates are used"}
        </p>
        <p className="mt-1 text-xs text-slate-400">
          This month: {payload?.totals.generations ?? 0} generations · estimated $
          {(payload?.totals.estimatedCostUsd ?? 0).toFixed(4)}
        </p>
        <button
          type="button"
          disabled={pending || !payload}
          onClick={() => void setPaused(!payload?.global.paused)}
          className="mt-3 rounded-lg bg-slate-100 px-3 py-2 text-sm font-semibold text-slate-900"
        >
          {payload?.global.paused
            ? "Clear emergency disable"
            : "Emergency disable AI Sales Assistant"}
        </button>
        <ul className="mt-4 space-y-3 text-xs text-slate-300">
          {(payload?.workspaces ?? []).map((workspace) => (
            <li
              key={workspace.id}
              className="rounded-lg border border-slate-700 p-3"
            >
              <p className="font-semibold text-slate-100">{workspace.name}</p>
              <p>
                {workspace.activated ? "activated" : "inactive"}
                {workspace.paused ? " · paused" : ""} · {workspace.usedThisMonth}/
                {workspace.monthlyLimit} · $
                {workspace.estimatedCostUsd.toFixed(4)}
              </p>
              <div className="mt-2 flex flex-wrap gap-2">
                <button
                  type="button"
                  disabled={pending}
                  onClick={() =>
                    void updateWorkspace(workspace.id, {
                      activated: !workspace.activated,
                    })
                  }
                  className="rounded border border-slate-500 px-2 py-1"
                >
                  {workspace.activated ? "Deactivate" : "Activate"}
                </button>
                <button
                  type="button"
                  disabled={pending}
                  onClick={() =>
                    void updateWorkspace(workspace.id, {
                      summaryEnabled: !workspace.summaryEnabled,
                    })
                  }
                  className="rounded border border-slate-500 px-2 py-1"
                >
                  Summary {workspace.summaryEnabled ? "on" : "off"}
                </button>
                <button
                  type="button"
                  disabled={pending}
                  onClick={() =>
                    void updateWorkspace(workspace.id, {
                      messagesEnabled: !workspace.messagesEnabled,
                    })
                  }
                  className="rounded border border-slate-500 px-2 py-1"
                >
                  Messages {workspace.messagesEnabled ? "on" : "off"}
                </button>
                <button
                  type="button"
                  disabled={pending}
                  onClick={() =>
                    void updateWorkspace(workspace.id, {
                      callPrepEnabled: !workspace.callPrepEnabled,
                    })
                  }
                  className="rounded border border-slate-500 px-2 py-1"
                >
                  Call prep {workspace.callPrepEnabled ? "on" : "off"}
                </button>
              </div>
            </li>
          ))}
        </ul>
        <ul className="mt-3 space-y-1 text-xs text-slate-400">
          {(payload?.errors ?? []).map((row) => (
            <li key={row.id}>
              {row.feature}: {row.error ?? "failed"}
            </li>
          ))}
        </ul>
        <ul className="mt-3 space-y-1 text-xs text-slate-400">
          {(payload?.audit ?? []).slice(0, 8).map((event) => (
            <li key={event.id}>
              {new Date(event.createdAt).toLocaleString()} · {event.summary}
            </li>
          ))}
        </ul>
      </PlatformPanel>
    </div>
  );
}
