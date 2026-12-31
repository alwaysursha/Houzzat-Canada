"use client";

import { useEffect, useState } from "react";
import { AgentLeadPicker, type AgentLeadPickerRow } from "@/components/agent/properties/AgentLeadPicker";

type PlannerStop = {
  id: string;
  mlsNumber: string;
  listing?: {
    addressLine?: string;
    city?: string;
    unitNumber?: string | null;
  } | null;
};

type PlannerTour = {
  id: string;
  sharePath?: string | null;
  viewingDate?: string | null;
  startAddress?: string | null;
  summary?: {
    distanceMeters?: number;
    durationSeconds?: number;
  } | null;
  stops: PlannerStop[];
};

function formatStop(stop: PlannerStop): string {
  const listing = stop.listing;
  if (!listing) return stop.mlsNumber;
  const unit = listing.unitNumber ? `#${listing.unitNumber} ` : "";
  return `${unit}${listing.addressLine ?? ""}, ${listing.city ?? ""}`.trim();
}

export function AgentViewingPlanner({
  mlsNumbers,
  onClose,
}: {
  mlsNumbers: string[];
  onClose: () => void;
}) {
  const [lead, setLead] = useState<AgentLeadPickerRow | null>(null);
  const [tour, setTour] = useState<PlannerTour | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);

  useEffect(() => {
    if (!lead) return;
    let cancelled = false;
    setBusy(true);
    setError(null);
    void fetch(`/api/agent/leads/${encodeURIComponent(lead.id)}/viewings-planner`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ mlsNumbers: mlsNumbers.slice(0, 10) }),
    })
      .then(async (res) => {
        const json = (await res.json()) as {
          ok?: boolean;
          tour?: PlannerTour;
          error?: string;
        };
        if (cancelled) return;
        if (!res.ok || !json.tour) {
          setError(json.error || "Could not open viewing plan");
          return;
        }
        setTour(json.tour);
      })
      .catch(() => {
        if (!cancelled) setError("Could not open viewing plan");
      })
      .finally(() => {
        if (!cancelled) setBusy(false);
      });
    return () => {
      cancelled = true;
    };
  }, [lead, mlsNumbers]);

  async function optimize() {
    if (!lead || !tour) return;
    setBusy(true);
    setError(null);
    try {
      const res = await fetch(
        `/api/agent/leads/${encodeURIComponent(lead.id)}/viewings-planner/optimize`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ tourId: tour.id, reorder: true }),
        },
      );
      const json = (await res.json()) as { tour?: PlannerTour; error?: string };
      if (!res.ok || !json.tour) {
        setError(json.error || "Could not optimize route");
        return;
      }
      setTour(json.tour);
      setStatusMsg("Route optimized.");
    } finally {
      setBusy(false);
    }
  }

  async function save() {
    if (!lead || !tour) return;
    setBusy(true);
    setError(null);
    try {
      const res = await fetch(
        `/api/agent/leads/${encodeURIComponent(lead.id)}/viewings-planner/save`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ tourId: tour.id }),
        },
      );
      const json = (await res.json()) as { tour?: PlannerTour; error?: string };
      if (!res.ok || !json.tour) {
        setError(json.error || "Could not save viewing plan");
        return;
      }
      setTour(json.tour);
      setStatusMsg("Viewing plan saved.");
    } finally {
      setBusy(false);
    }
  }

  async function copyShareLink() {
    if (!lead || !tour?.sharePath) {
      setError("Save the viewing plan before sharing it.");
      return;
    }
    const url = `${window.location.origin}${tour.sharePath}`;
    await navigator.clipboard.writeText(url);
    await fetch(
      `/api/agent/leads/${encodeURIComponent(lead.id)}/viewings-planner/share-activity`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ channel: "copy_link" }),
      },
    );
    setStatusMsg("Viewing plan link copied.");
  }

  async function shareCrm(channel: "crm_email" | "crm_chat") {
    if (!lead) return;
    setBusy(true);
    setError(null);
    try {
      const res = await fetch(
        `/api/agent/leads/${encodeURIComponent(lead.id)}/viewings-planner/share-activity`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ channel, targetLeadId: lead.id }),
        },
      );
      const json = (await res.json()) as { error?: string };
      if (!res.ok) {
        setError(json.error || "Could not share viewing plan");
        return;
      }
      setStatusMsg(
        channel === "crm_email"
          ? "Viewing plan emailed to the lead."
          : "Viewing plan sent in lead chat.",
      );
    } finally {
      setBusy(false);
    }
  }

  if (!lead) {
    return (
      <AgentLeadPicker
        title="Plan viewings"
        confirmLabel="Open planner"
        onClose={onClose}
        onConfirm={(selected) => setLead(selected)}
      />
    );
  }

  return (
    <div className="fixed inset-0 z-[75] flex items-end justify-center bg-ink/40 p-4 sm:items-center">
      <div className="flex max-h-[90dvh] w-full max-w-xl flex-col overflow-hidden rounded-2xl border border-line bg-surface shadow-xl">
        <div className="flex items-center justify-between border-b border-line px-4 py-3">
          <div>
            <p className="text-sm font-semibold text-ink">Viewing planner</p>
            <p className="text-xs text-ink/50">{lead.name}</p>
          </div>
          <button type="button" onClick={onClose} className="text-sm text-ink/55">
            Close
          </button>
        </div>
        <div className="space-y-3 overflow-y-auto p-4">
          {busy ? <p className="text-sm text-ink/50">Updating plan…</p> : null}
          {error ? <p className="text-sm text-red-700">{error}</p> : null}
          {statusMsg ? <p className="text-sm text-teal-800">{statusMsg}</p> : null}
          <ol className="space-y-2">
            {(tour?.stops ?? []).map((stop, index) => (
              <li
                key={stop.id}
                className="rounded-xl border border-line bg-mist px-3 py-2 text-sm text-ink"
              >
                {index + 1}. {formatStop(stop)}
              </li>
            ))}
          </ol>
          {tour?.summary?.distanceMeters != null ? (
            <p className="text-xs text-ink/50">
              {(tour.summary.distanceMeters / 1000).toFixed(1)} km
              {tour.summary.durationSeconds
                ? ` · ${Math.round(tour.summary.durationSeconds / 60)} min`
                : ""}
            </p>
          ) : null}
        </div>
        <div className="grid gap-2 border-t border-line p-4 sm:grid-cols-2">
          <button
            type="button"
            disabled={busy || !tour}
            onClick={() => void optimize()}
            className="rounded-xl border border-line px-3 py-2 text-sm font-medium"
          >
            Optimize route
          </button>
          <button
            type="button"
            disabled={busy || !tour}
            onClick={() => void save()}
            className="rounded-xl bg-teal-700 px-3 py-2 text-sm font-semibold text-white"
          >
            Save plan
          </button>
          <button
            type="button"
            disabled={busy || !tour}
            onClick={() => void copyShareLink()}
            className="rounded-xl border border-line px-3 py-2 text-sm font-medium"
          >
            Copy share link
          </button>
          <button
            type="button"
            disabled={busy || !tour}
            onClick={() => void shareCrm("crm_email")}
            className="rounded-xl border border-line px-3 py-2 text-sm font-medium"
          >
            Email plan
          </button>
          <button
            type="button"
            disabled={busy || !tour}
            onClick={() => void shareCrm("crm_chat")}
            className="rounded-xl border border-line px-3 py-2 text-sm font-medium sm:col-span-2"
          >
            Send plan in chat
          </button>
        </div>
      </div>
    </div>
  );
}
