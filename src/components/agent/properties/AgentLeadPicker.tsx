"use client";

import { useEffect, useState } from "react";

export type AgentLeadPickerRow = {
  id: string;
  name: string;
  email: string | null;
  phone: string | null;
  emailEligible: boolean;
  emailBlockReason: string | null;
};

export function AgentLeadPicker({
  title,
  requireEmail = false,
  confirmLabel,
  busy = false,
  error,
  onClose,
  onConfirm,
}: {
  title: string;
  requireEmail?: boolean;
  confirmLabel: string;
  busy?: boolean;
  error?: string | null;
  onClose: () => void;
  onConfirm: (lead: AgentLeadPickerRow, note: string) => void;
}) {
  const [query, setQuery] = useState("");
  const [leads, setLeads] = useState<AgentLeadPickerRow[]>([]);
  const [loading, setLoading] = useState(false);
  const [selected, setSelected] = useState<AgentLeadPickerRow | null>(null);
  const [note, setNote] = useState("");
  const [loadError, setLoadError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    const timer = setTimeout(() => {
      setLoading(true);
      setLoadError(null);
      void fetch(
        `/api/agent/properties/leads?q=${encodeURIComponent(query.trim())}`,
      )
        .then(async (res) => {
          const json = (await res.json()) as {
            ok?: boolean;
            data?: { leads?: AgentLeadPickerRow[] };
            error?: string;
          };
          if (cancelled) return;
          if (!res.ok || !json.ok) {
            setLoadError(json.error || "Could not load leads");
            setLeads([]);
            return;
          }
          setLeads(json.data?.leads ?? []);
        })
        .catch(() => {
          if (!cancelled) setLoadError("Could not load leads");
        })
        .finally(() => {
          if (!cancelled) setLoading(false);
        });
    }, 250);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [query]);

  const blocked =
    requireEmail && selected ? !selected.emailEligible : false;

  return (
    <div className="fixed inset-0 z-[80] flex items-end justify-center bg-ink/40 p-4 sm:items-center">
      <div className="flex max-h-[90dvh] w-full max-w-lg flex-col overflow-hidden rounded-2xl border border-line bg-surface shadow-xl">
        <div className="flex items-center justify-between border-b border-line px-4 py-3">
          <h2 className="text-sm font-semibold text-ink">{title}</h2>
          <button
            type="button"
            onClick={onClose}
            className="text-sm text-ink/55 hover:text-ink"
          >
            Close
          </button>
        </div>
        <div className="space-y-3 overflow-y-auto p-4">
          <input
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Search leads"
            className="w-full rounded-xl border border-line bg-mist px-3 py-2 text-sm text-ink outline-none focus:border-teal-700"
          />
          {loading ? (
            <p className="text-sm text-ink/50">Loading leads…</p>
          ) : null}
          {loadError ? <p className="text-sm text-red-700">{loadError}</p> : null}
          <ul className="divide-y divide-line rounded-xl border border-line">
            {leads.map((lead) => (
              <li key={lead.id}>
                <button
                  type="button"
                  onClick={() => setSelected(lead)}
                  className={`flex w-full flex-col items-start px-3 py-2 text-left ${
                    selected?.id === lead.id ? "bg-teal-700/10" : "bg-surface"
                  }`}
                >
                  <span className="text-sm font-medium text-ink">{lead.name}</span>
                  <span className="text-xs text-ink/50">
                    {lead.email || lead.phone || "No contact"}
                  </span>
                  {requireEmail && !lead.emailEligible ? (
                    <span className="text-xs text-amber-700">
                      {lead.emailBlockReason}
                    </span>
                  ) : null}
                </button>
              </li>
            ))}
          </ul>
          {requireEmail ? (
            <textarea
              value={note}
              onChange={(event) => setNote(event.target.value)}
              placeholder="Optional note"
              rows={3}
              className="w-full rounded-xl border border-line bg-mist px-3 py-2 text-sm text-ink outline-none focus:border-teal-700"
            />
          ) : null}
          {error ? <p className="text-sm text-red-700">{error}</p> : null}
        </div>
        <div className="border-t border-line p-4">
          <button
            type="button"
            disabled={!selected || blocked || busy}
            onClick={() => selected && onConfirm(selected, note)}
            className="w-full rounded-xl bg-teal-700 px-4 py-2.5 text-sm font-semibold text-white disabled:opacity-50"
          >
            {busy ? "Working…" : confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
}
