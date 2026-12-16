"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { Button } from "@/components/ui/button";

type ListingOpt = {
  mlsNumber: string;
  label: string;
  lat: number;
  lng: number;
  city: string;
  community: string | null;
  beds: number;
  baths: number;
  addressLine: string;
};

type Report = {
  id: string;
  token: string;
  subjectAddress: string | null;
  city: string;
  createdAt: string;
};

export function CmaClient({ listings }: { listings: ListingOpt[] }) {
  const [mls, setMls] = useState(listings[0]?.mlsNumber ?? "");
  const [pending, setPending] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [summary, setSummary] = useState<string | null>(null);
  const [reports, setReports] = useState<Report[]>([]);

  async function loadReports() {
    const res = await fetch("/api/agent/cma");
    if (!res.ok) return;
    const data = (await res.json()) as { items: Report[] };
    setReports(data.items ?? []);
  }

  useEffect(() => {
    void loadReports();
  }, []);

  async function generate() {
    const listing = listings.find((l) => l.mlsNumber === mls);
    if (!listing) return;
    setPending(true);
    setMessage(null);
    const res = await fetch("/api/agent/cma", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        listingMls: listing.mlsNumber,
        address: listing.addressLine,
        city: listing.city,
        community: listing.community ?? undefined,
        beds: listing.beds,
        baths: listing.baths,
        lat: listing.lat,
        lng: listing.lng,
      }),
    });
    const data = (await res.json()) as {
      error?: string;
      shareUrl?: string;
      summary?: string;
    };
    setPending(false);
    if (!res.ok) {
      setMessage(data.error ?? "Could not generate CMA.");
      return;
    }
    setSummary(data.summary ?? null);
    setMessage("Draft saved. Open CMA Studio to download the PDF or invite a lead.");
    await loadReports();
  }

  return (
    <div className="space-y-8">
      <div className="max-w-xl space-y-3 rounded-2xl border border-line bg-surface p-5">
        <label className="block space-y-1 text-sm">
          <span className="font-medium">Subject listing</span>
          <select
            className="w-full rounded-lg border border-line px-3 py-2"
            value={mls}
            onChange={(e) => setMls(e.target.value)}
          >
            {listings.map((l) => (
              <option key={l.mlsNumber} value={l.mlsNumber}>
                {l.label}
              </option>
            ))}
          </select>
        </label>
        <Button type="button" onClick={() => void generate()} disabled={pending || !mls}>
          {pending ? "Building…" : "Generate CMA draft"}
        </Button>
        {message ? <p className="text-sm text-ink/65">{message}</p> : null}
        {summary ? <p className="text-sm text-ink/80">{summary}</p> : null}
        <Link href="/agent/cma/studio" className="text-sm text-canopy">
          Open CMA Studio
        </Link>
      </div>

      <section className="space-y-3">
        <h2 className="font-semibold">Recent CMAs</h2>
        <ul className="divide-y divide-line rounded-2xl border border-line bg-surface">
          {reports.map((r) => (
            <li
              key={r.id}
              className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 text-sm"
            >
              <span>
                {r.subjectAddress ?? "Subject"} · {r.city}
              </span>
              <Link href="/agent/cma/studio" className="text-canopy">
                Studio
              </Link>
            </li>
          ))}
          {reports.length === 0 ? (
            <li className="px-4 py-6 text-sm text-ink/50">No CMAs yet.</li>
          ) : null}
        </ul>
        <p className="text-xs text-ink/45">
          Download the PDF from CMA Studio. A client link works only after you invite that lead.
        </p>
      </section>
    </div>
  );
}
