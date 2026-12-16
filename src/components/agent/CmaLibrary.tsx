"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useState, type FormEvent } from "react";

type SavedDraft = {
  id: string;
  address: string | null;
  city: string;
  createdAt: string;
  updatedAt: string;
  revoked: boolean;
  status: "Draft" | "In review" | "Priced";
  coverUrl: string | null;
};

function reportDate(value: string) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  return date.toLocaleDateString("en-CA", {
    day: "numeric",
    month: "short",
    year: "numeric",
  });
}

export function CmaLibrary() {
  const router = useRouter();
  const [drafts, setDrafts] = useState<SavedDraft[] | null>(null);
  const [query, setQuery] = useState("");
  const [address, setAddress] = useState("");
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      const res = await fetch("/api/agent/cma/studio?drafts=1");
      if (cancelled) return;
      if (res.status === 401) {
        setError("Sign in to see saved reports.");
        setDrafts([]);
        return;
      }
      if (!res.ok) {
        setError("Saved reports could not be loaded.");
        setDrafts([]);
        return;
      }
      const data = (await res.json()) as { drafts?: SavedDraft[] };
      setDrafts(data.drafts ?? []);
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  const visible = useMemo(() => {
    const needle = query.trim().toLowerCase();
    const rows = drafts ?? [];
    if (!needle) return rows;
    return rows.filter((draft) =>
      `${draft.address ?? ""} ${draft.city} ${draft.status}`.toLowerCase().includes(needle),
    );
  }, [drafts, query]);

  function startAuto(event: FormEvent) {
    event.preventDefault();
    const next = address.trim();
    const params = new URLSearchParams({ mode: "auto" });
    if (next) params.set("address", next);
    router.push(`/agent/cma/studio?${params.toString()}`);
  }

  return (
    <div className="space-y-4">
      <div className="grid gap-3 lg:grid-cols-[minmax(0,1.6fr)_minmax(16rem,0.7fr)]">
        <form
          onSubmit={startAuto}
          className="rounded-2xl bg-canopy px-4 py-4 text-white shadow-sm sm:px-5"
        >
          <p className="text-xs font-medium uppercase tracking-[0.16em] text-white/75">
            Auto Generate
          </p>
          <h2 className="mt-1 font-display text-2xl leading-tight">Start from an address</h2>
          <label className="mt-3 block text-sm text-white/80">
            Property address or MLS number
            <input
              className="mt-1 w-full rounded-lg border border-white/20 bg-white px-3 py-2 text-ink"
              value={address}
              placeholder="79 Grand Flats Trail, Kitchener"
              onChange={(event) => setAddress(event.target.value)}
            />
          </label>
          <button
            type="submit"
            className="mt-3 rounded-lg bg-white px-4 py-2 text-sm font-medium text-canopy-deep"
          >
            Generate CMA
          </button>
        </form>
        <Link
          href="/agent/cma/studio?mode=manual"
          className="flex flex-col justify-between rounded-2xl border border-line bg-surface px-4 py-4 shadow-sm"
        >
          <span>
            <span className="text-xs font-medium uppercase tracking-[0.16em] text-ink/50">
              Manual
            </span>
            <span className="mt-1 block font-display text-xl text-ink">Enter a property</span>
          </span>
          <span className="mt-3 text-sm font-medium text-canopy">Open manual CMA</span>
        </Link>
      </div>

      <section className="rounded-2xl border border-line bg-surface p-4 shadow-sm">
        <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
          <h2 className="font-display text-xl text-ink">Saved reports</h2>
          <label className="min-w-0 text-sm text-ink/70 sm:w-64">
            <span className="sr-only">Search saved reports</span>
            <input
              className="w-full rounded-lg border border-line px-3 py-2"
              value={query}
              placeholder="Search address or city"
              onChange={(event) => setQuery(event.target.value)}
            />
          </label>
        </div>
        {drafts == null ? <p className="mt-3 text-sm text-ink/60">Loading saved reports…</p> : null}
        {error ? <p className="mt-3 text-sm text-ink/70">{error}</p> : null}
        {drafts != null && !error && visible.length === 0 ? (
          <p className="mt-3 text-sm text-ink/60">
            {query.trim() ? "No saved report matches that search." : "No saved reports yet."}
          </p>
        ) : null}
        <ul className="mt-3 divide-y divide-line">
          {visible.map((draft) => (
            <li key={draft.id}>
              <Link
                href={`/agent/cma/studio?draft=${draft.id}`}
                className="flex min-w-0 items-center gap-3 py-2.5"
              >
                {draft.coverUrl ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={draft.coverUrl}
                    alt=""
                    className="h-12 w-16 shrink-0 rounded-md object-cover"
                  />
                ) : (
                  <span className="flex h-12 w-16 shrink-0 items-center justify-center rounded-md bg-mist text-[10px] leading-tight text-ink/45">
                    No photo
                  </span>
                )}
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-medium text-ink">
                    {draft.address || "Untitled subject"}
                    {draft.city ? `, ${draft.city}` : ""}
                  </span>
                  <span className="mt-0.5 block truncate text-xs text-ink/60">
                    {draft.status}
                    {draft.revoked ? " · Invitation revoked" : ""}
                    {" · "}
                    {reportDate(draft.updatedAt)}
                  </span>
                </span>
                <span className="shrink-0 text-sm font-medium text-canopy">Reopen</span>
              </Link>
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}
