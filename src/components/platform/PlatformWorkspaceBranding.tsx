"use client";

import { useState } from "react";

type BrandingView = {
  logoUrl: string | null;
  brokerageLogoUrl: string | null;
  faviconUrl: string | null;
  websitePortraitUrl: string | null;
  primaryColor: string | null;
  secondaryColor: string | null;
  accentColor: string | null;
  version: number;
};

type AssetKind = "logo" | "favicon" | "brokerage-logo" | "agent-profile";

type ApiEnvelope<T> = { ok: true; data: T } | { ok: false; code: string; message: string };

const ASSETS: Array<{ kind: AssetKind; label: string; field: keyof BrandingView }> = [
  { kind: "logo", label: "Primary business logo", field: "logoUrl" },
  { kind: "favicon", label: "Favicon", field: "faviconUrl" },
  { kind: "brokerage-logo", label: "Brokerage logo", field: "brokerageLogoUrl" },
  { kind: "agent-profile", label: "Website portrait", field: "websitePortraitUrl" },
];

export function PlatformWorkspaceBranding({ workspaceId }: { workspaceId: string }) {
  const [view, setView] = useState<BrandingView | null>(null);
  const [primaryColor, setPrimaryColor] = useState("");
  const [secondaryColor, setSecondaryColor] = useState("");
  const [accentColor, setAccentColor] = useState("");
  const [pending, setPending] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const base = `/api/platform/v1/workspaces/${encodeURIComponent(workspaceId)}/branding`;

  function apply(data: BrandingView) {
    setView(data);
    setPrimaryColor(data.primaryColor ?? "");
    setSecondaryColor(data.secondaryColor ?? "");
    setAccentColor(data.accentColor ?? "");
  }

  async function load() {
    setPending("load");
    setError(null);
    setFeedback(null);
    try {
      const response = await fetch(base, { headers: { Accept: "application/json" } });
      const body = (await response.json()) as ApiEnvelope<BrandingView>;
      if (!response.ok || !body.ok) {
        setError(body.ok === false ? body.message : "Branding could not be loaded.");
        return;
      }
      apply(body.data);
    } catch {
      setError("Network error.");
    } finally {
      setPending(null);
    }
  }

  async function saveColours() {
    setPending("colours");
    setError(null);
    setFeedback(null);
    try {
      const response = await fetch(base, {
        method: "PATCH",
        headers: { Accept: "application/json", "Content-Type": "application/json" },
        body: JSON.stringify({ primaryColor, secondaryColor, accentColor }),
      });
      const body = (await response.json()) as ApiEnvelope<BrandingView>;
      if (!response.ok || !body.ok) {
        setError(body.ok === false ? body.message : "Brand colours could not be saved.");
        return;
      }
      apply(body.data);
      setFeedback("Brand colours saved.");
    } catch {
      setError("Network error.");
    } finally {
      setPending(null);
    }
  }

  async function upload(kind: AssetKind, file: File | null) {
    if (!file) return;
    setPending(kind);
    setError(null);
    setFeedback(null);
    try {
      const form = new FormData();
      form.set("kind", kind);
      form.set("file", file);
      const response = await fetch(`${base}/assets`, { method: "POST", body: form });
      const body = (await response.json()) as ApiEnvelope<unknown>;
      if (!response.ok || !body.ok) {
        setError(body.ok === false ? body.message : "Asset could not be uploaded.");
        return;
      }
      await load();
      setFeedback("Branding asset saved.");
    } catch {
      setError("Network error.");
    } finally {
      setPending(null);
    }
  }

  async function clearAsset(kind: AssetKind) {
    setPending(`clear-${kind}`);
    setError(null);
    setFeedback(null);
    try {
      const response = await fetch(`${base}/assets?kind=${encodeURIComponent(kind)}`, {
        method: "DELETE",
      });
      const body = (await response.json()) as ApiEnvelope<unknown>;
      if (!response.ok || !body.ok) {
        setError(body.ok === false ? body.message : "Asset could not be removed.");
        return;
      }
      await load();
      setFeedback("Branding asset removed.");
    } catch {
      setError("Network error.");
    } finally {
      setPending(null);
    }
  }

  return (
    <section className="rounded-2xl border border-slate-800 bg-slate-900/60 p-5">
      <h2 className="text-sm font-semibold text-slate-100">Workspace branding</h2>
      <p className="mt-1 text-xs text-slate-400">
        Shared logo, favicon, colours, and website portrait. The website portrait stays separate from the agent headshot. An empty portrait lets the website use the headshot.
      </p>
      <div className="mt-4">
        <button
          type="button"
          disabled={pending != null}
          onClick={() => void load()}
          className="rounded-lg border border-slate-700 px-3 py-2 text-sm text-slate-100 hover:bg-slate-800 disabled:opacity-60"
        >
          {pending === "load" ? "Loading…" : "Show workspace branding"}
        </button>
      </div>
      {view ? (
        <div className="mt-4 space-y-4">
          <p className="text-xs text-slate-400">Branding version {view.version}</p>
          {ASSETS.map((asset) => {
            const url = view[asset.field];
            const href = typeof url === "string" ? url : "";
            return (
              <div key={asset.kind} className="rounded-xl border border-slate-800 p-3">
                <p className="text-sm text-slate-100">{asset.label}</p>
                {href ? (
                  <p className="mt-1 truncate text-xs text-slate-400">{href}</p>
                ) : (
                  <p className="mt-1 text-xs text-slate-500">Not set</p>
                )}
                <div className="mt-2 flex flex-wrap gap-2">
                  <label className="rounded-lg border border-slate-700 px-3 py-2 text-sm text-slate-100">
                    {pending === asset.kind ? "Uploading…" : "Upload"}
                    <input
                      type="file"
                      accept="image/jpeg,image/png,image/webp"
                      className="sr-only"
                      disabled={pending != null}
                      onChange={(event) => {
                        const file = event.target.files?.[0] ?? null;
                        event.target.value = "";
                        void upload(asset.kind, file);
                      }}
                    />
                  </label>
                  {href ? (
                    <button
                      type="button"
                      disabled={pending != null}
                      onClick={() => void clearAsset(asset.kind)}
                      className="rounded-lg border border-slate-700 px-3 py-2 text-sm text-slate-100 disabled:opacity-60"
                    >
                      {pending === `clear-${asset.kind}` ? "Removing…" : "Remove"}
                    </button>
                  ) : null}
                </div>
              </div>
            );
          })}
          <div className="grid gap-3 sm:grid-cols-3">
            <label className="text-xs text-slate-400">
              Primary colour
              <input
                value={primaryColor}
                onChange={(event) => setPrimaryColor(event.target.value)}
                placeholder="#142B42"
                className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-slate-100"
              />
            </label>
            <label className="text-xs text-slate-400">
              Secondary colour
              <input
                value={secondaryColor}
                onChange={(event) => setSecondaryColor(event.target.value)}
                placeholder="#F7F5F2"
                className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-slate-100"
              />
            </label>
            <label className="text-xs text-slate-400">
              Accent colour
              <input
                value={accentColor}
                onChange={(event) => setAccentColor(event.target.value)}
                placeholder="#C4A46B"
                className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-slate-100"
              />
            </label>
          </div>
          <button
            type="button"
            disabled={pending != null}
            onClick={() => void saveColours()}
            className="rounded-lg bg-slate-100 px-3 py-2 text-sm font-semibold text-slate-950 disabled:opacity-60"
          >
            {pending === "colours" ? "Saving…" : "Save brand colours"}
          </button>
        </div>
      ) : null}
      {feedback ? <p className="mt-3 text-sm text-emerald-300">{feedback}</p> : null}
      {error ? <p className="mt-3 text-sm text-rose-300">{error}</p> : null}
    </section>
  );
}
