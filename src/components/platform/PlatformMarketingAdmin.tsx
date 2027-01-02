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

type LibraryPayload = {
  library: Array<{
    libraryKey: string;
    name: string;
    status: string;
    version: number;
    publishedVersion: number | null;
    triggerActive: boolean;
    pipelineStage: string | null;
    outreachClass: string;
    steps: Array<{ position: number; channel: string; subject: string | null; body: string }>;
  }>;
  copies: Array<{ libraryKey: string | null; status: string; _count: { _all: number } }>;
  enrollments: Array<{ status: string; _count: { _all: number } }>;
  deliveries: Array<{ channel: string; status: string; _count: { _all: number } }>;
  audit: Array<{ id: string; summary: string; createdAt: string }>;
};

export function PlatformMarketingAdmin() {
  const [payload, setPayload] = useState<Payload | null>(null);
  const [automation, setAutomation] = useState<{
    global: { paused: boolean; lastWorkerAt: string | null };
    workspaces: Array<{
      id: string;
      name: string;
      activated: boolean;
      paused: boolean;
      runCount: number;
    }>;
    recent: Array<{
      id: string;
      workspaceId: string;
      ruleKey: string;
      status: string;
      summary: string;
    }>;
    health?: {
      failedLast7d: number;
      confirmedPreferenceCount: number;
      phase3Runs: Array<{
        ruleKey: string;
        status: string;
        _count: { _all: number };
      }>;
    };
  } | null>(null);
  const [library, setLibrary] = useState<LibraryPayload | null>(null);
  const [previewKey, setPreviewKey] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  async function load() {
    const [controlRes, libraryRes, automationRes] = await Promise.all([
      fetch("/api/platform/v1/marketing"),
      fetch("/api/platform/v1/marketing/library"),
      fetch("/api/platform/v1/intelligent-automation"),
    ]);
    const body = (await controlRes.json()) as {
      ok?: boolean;
      data?: Payload;
      message?: string;
    };
    const libraryBody = (await libraryRes.json()) as {
      ok?: boolean;
      data?: LibraryPayload;
      message?: string;
    };
    if (body.ok && body.data) setPayload(body.data);
    else setError(body.message ?? "Unable to load marketing controls");
    if (libraryBody.ok && libraryBody.data) setLibrary(libraryBody.data);
    const automationBody = (await automationRes.json()) as {
      ok?: boolean;
      data?: typeof automation;
      message?: string;
    };
    if (automationBody.ok && automationBody.data) setAutomation(automationBody.data);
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

  async function setLibraryStatus(
    libraryKey: string,
    status: "DRAFT" | "PUBLISHED" | "RETIRED",
  ) {
    setPending(true);
    const response = await fetch(
      `/api/platform/v1/marketing/library/${encodeURIComponent(libraryKey)}`,
      {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status }),
      },
    );
    setPending(false);
    if (!response.ok) {
      setError("Unable to update library campaign");
      return;
    }
    await load();
  }

  const preview =
    library?.library.find((item) => item.libraryKey === previewKey) ?? null;

  return (
    <>
      <PlatformPageHeader
        title="Marketing Centre"
        description="Default campaign library, global emergency pause, and workspace availability. Tenant copies stay independent after customization."
      />
      {error ? <p className="mb-4 text-sm text-rose-300">{error}</p> : null}
      <PlatformPanel title="Intelligent Automation">
        <p className="text-sm text-slate-300">
          Emergency pause: {automation?.global.paused ? "On" : "Off"}. This does
          not pause marketing campaigns or other communications.
        </p>
        <p className="mt-1 text-xs text-slate-400">
          Last worker:{" "}
          {automation?.global.lastWorkerAt
            ? new Date(automation.global.lastWorkerAt).toLocaleString("en-CA")
            : "Not run yet"}
        </p>
        <button
          type="button"
          disabled={pending || !automation}
          onClick={() => {
            void (async () => {
              setPending(true);
              const response = await fetch("/api/platform/v1/intelligent-automation", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ paused: !automation?.global.paused }),
              });
              setPending(false);
              if (!response.ok) {
                setError("Unable to update automation pause");
                return;
              }
              await load();
            })();
          }}
          className="mt-3 rounded-lg bg-slate-100 px-3 py-2 text-sm font-semibold text-slate-900"
        >
          {automation?.global.paused
            ? "Clear automation pause"
            : "Pause Intelligent Automation"}
        </button>
        <ul className="mt-3 space-y-1 text-xs text-slate-300">
          {(automation?.workspaces ?? []).map((workspace) => (
            <li key={workspace.id}>
              {workspace.name}: {workspace.activated ? "activated" : "inactive"}
              {workspace.paused ? " · paused" : ""} · {workspace.runCount} runs
            </li>
          ))}
        </ul>
        <p className="mt-3 text-xs text-slate-400">
          Failed runs in 7 days: {automation?.health?.failedLast7d ?? 0}. Confirmed
          buyer preferences: {automation?.health?.confirmedPreferenceCount ?? 0}.
        </p>
        <ul className="mt-2 space-y-1 text-xs text-slate-300">
          {(automation?.health?.phase3Runs ?? []).map((row) => (
            <li key={`${row.ruleKey}:${row.status}`}>
              {row.ruleKey}: {row.status} · {row._count._all}
            </li>
          ))}
        </ul>
        <ul className="mt-2 space-y-1 text-xs text-slate-400">
          {(automation?.recent ?? [])
            .filter((row) => row.status === "FAILED")
            .slice(0, 8)
            .map((row) => (
              <li key={row.id}>
                {row.ruleKey}: {row.summary}
              </li>
            ))}
        </ul>
      </PlatformPanel>
      <div className="mt-6">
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
      </div>
      <div className="mt-6">
        <PlatformPanel title="Default campaign library">
          <ul className="space-y-2 text-sm text-slate-200">
            {(library?.library ?? []).map((item) => (
              <li key={item.libraryKey} className="rounded-lg border border-slate-700 p-3">
                <button
                  type="button"
                  onClick={() => setPreviewKey(item.libraryKey)}
                  className="text-left"
                >
                  {item.name} · {item.status} · v{item.version} ·{" "}
                  {item.triggerActive ? "trigger on" : "template only"}
                </button>
                <div className="mt-2 flex flex-wrap gap-2">
                  <button
                    type="button"
                    disabled={pending}
                    onClick={() => void setLibraryStatus(item.libraryKey, "PUBLISHED")}
                    className="rounded bg-slate-100 px-2 py-1 text-xs font-semibold text-slate-900"
                  >
                    Publish
                  </button>
                  <button
                    type="button"
                    disabled={pending}
                    onClick={() => void setLibraryStatus(item.libraryKey, "DRAFT")}
                    className="rounded border border-slate-500 px-2 py-1 text-xs"
                  >
                    Draft
                  </button>
                  <button
                    type="button"
                    disabled={pending}
                    onClick={() => void setLibraryStatus(item.libraryKey, "RETIRED")}
                    className="rounded border border-slate-500 px-2 py-1 text-xs"
                  >
                    Retire
                  </button>
                </div>
              </li>
            ))}
          </ul>
          {preview ? (
            <div className="mt-4 rounded-lg border border-slate-700 p-3 text-sm text-slate-200">
              <p className="font-semibold">{preview.name}</p>
              <p className="mt-1 text-slate-400">
                Tenant-branded preview uses placeholders until a workspace sends.
              </p>
              <ol className="mt-2 space-y-2">
                {preview.steps.map((step) => (
                  <li key={step.position}>
                    Step {step.position + 1} · {step.channel}
                    {step.subject ? ` · ${step.subject}` : ""}
                    <p className="whitespace-pre-wrap text-slate-400">{step.body}</p>
                  </li>
                ))}
              </ol>
            </div>
          ) : null}
        </PlatformPanel>
      </div>
      <div className="mt-6">
        <PlatformPanel title="Adoption and usage">
          <ul className="space-y-1 text-sm text-slate-200">
            {(library?.copies ?? []).map((row) => (
              <li key={`${row.libraryKey}-${row.status}`}>
                {row.libraryKey} · {row.status}: {row._count._all}
              </li>
            ))}
            {(library?.deliveries ?? []).map((row) => (
              <li key={`${row.channel}-${row.status}`}>
                {row.channel} {row.status}: {row._count._all}
              </li>
            ))}
          </ul>
        </PlatformPanel>
      </div>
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
      <div className="mt-6">
        <PlatformPanel title="Audit history">
          <ul className="space-y-1 text-sm text-slate-200">
            {(library?.audit ?? []).map((event) => (
              <li key={event.id}>
                {new Date(event.createdAt).toLocaleString()} · {event.summary}
              </li>
            ))}
          </ul>
        </PlatformPanel>
      </div>
    </>
  );
}
