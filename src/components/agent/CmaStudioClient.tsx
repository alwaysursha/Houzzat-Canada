"use client";

import { useMemo, useState } from "react";
import { CmaRadiusMap } from "@/components/agent/CmaRadiusMap";
import { STUDIO_PROPERTY_TYPES } from "@/lib/cma/studio-subject";
import {
  summarizeSoldEvidence,
  soldEvidencePrice,
  type EvidenceSummary,
} from "@/lib/cma/valuation";
import type { CmaSelectedComp } from "@/lib/cma/schema";

const STEPS = [
  "Subject",
  "Details",
  "Comparables",
  "Adjust",
  "Pricing",
  "Preview",
  "Deliver",
] as const;

type Origin = "MLS" | "HISTORICAL" | "MANUAL";
type Hit = {
  mlsNumber: string;
  addressLine: string;
  city: string;
  status: string;
  listPrice: number;
  soldPrice: number | null;
  lat: number;
  lng: number;
  beds: number;
  baths: number;
  propertyType: string;
};
type ClientHit = { id: string; name: string | null; email: string | null; phone: string | null };
type Brand = { displayName: string; logoUrl: string | null; primaryColor: string };

function money(value: number | null | undefined): string {
  if (value == null) return "—";
  return `$${Math.round(value).toLocaleString()}`;
}

export function CmaStudioClient() {
  const [step, setStep] = useState(0);
  const [origin, setOrigin] = useState<Origin>("MLS");
  const [query, setQuery] = useState("");
  const [hits, setHits] = useState<Hit[]>([]);
  const [selected, setSelected] = useState<Hit | null>(null);
  const [addressLine, setAddressLine] = useState("");
  const [city, setCity] = useState("");
  const [propertyType, setPropertyType] = useState<(typeof STUDIO_PROPERTY_TYPES)[number]>("DETACHED");
  const [beds, setBeds] = useState("");
  const [baths, setBaths] = useState("");
  const [lat, setLat] = useState("");
  const [lng, setLng] = useState("");
  const [draftId, setDraftId] = useState<string | null>(null);
  const [token, setToken] = useState<string | null>(null);
  const [updatedAt, setUpdatedAt] = useState<string | null>(null);
  const [comps, setComps] = useState<CmaSelectedComp[]>([]);
  const [expansion, setExpansion] = useState<string | null>(null);
  const [radiusKm, setRadiusKm] = useState("1.5");
  const [soldDays, setSoldDays] = useState("90");
  const [expand, setExpand] = useState(true);
  const [price, setPrice] = useState("");
  const [note, setNote] = useState("");
  const [clientQuery, setClientQuery] = useState("");
  const [clients, setClients] = useState<ClientHit[]>([]);
  const [leadId, setLeadId] = useState<string | null>(null);
  const [brand, setBrand] = useState<Brand | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  const evidence: EvidenceSummary = useMemo(() => summarizeSoldEvidence(comps), [comps]);
  const sold = comps.filter((comp) => comp.role === "SOLD");
  const competition = comps.filter((comp) => comp.role !== "SOLD");

  async function searchProperties() {
    setPending(true);
    setMessage(null);
    const res = await fetch(`/api/agent/cma/studio?q=${encodeURIComponent(query)}`);
    setPending(false);
    if (!res.ok) {
      setMessage(res.status === 401 ? "Sign in to search listings." : "Property search is unavailable.");
      return;
    }
    const data = (await res.json()) as { items?: Hit[] };
    setHits(data.items ?? []);
    if ((data.items ?? []).length === 0) setMessage("No authorized listing matched that search.");
  }

  async function searchClients() {
    const res = await fetch(`/api/agent/cma/studio?client=${encodeURIComponent(clientQuery)}`);
    if (!res.ok) return;
    const data = (await res.json()) as { clients?: ClientHit[] };
    setClients(data.clients ?? []);
  }

  function choose(hit: Hit) {
    setSelected(hit);
    setAddressLine(hit.addressLine);
    setCity(hit.city);
    setLat(String(hit.lat));
    setLng(String(hit.lng));
    setBeds(String(hit.beds));
    setBaths(String(hit.baths));
    setOrigin(hit.status === "ACTIVE" ? "MLS" : "HISTORICAL");
    if (STUDIO_PROPERTY_TYPES.includes(hit.propertyType as (typeof STUDIO_PROPERTY_TYPES)[number])) {
      setPropertyType(hit.propertyType as (typeof STUDIO_PROPERTY_TYPES)[number]);
    }
  }

  async function saveDraft() {
    setPending(true);
    setMessage(null);
    const res = await fetch("/api/agent/cma/studio", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        leadId,
        subject: {
          origin,
          mlsNumber: origin === "MANUAL" ? null : selected?.mlsNumber ?? null,
          addressLine,
          city,
          propertyType,
          beds: beds.trim() === "" ? null : Number(beds),
          baths: baths.trim() === "" ? null : Number(baths),
          lat: Number(lat),
          lng: Number(lng),
        },
      }),
    });
    const data = (await res.json()) as { error?: string; id?: string; token?: string; updatedAt?: string };
    setPending(false);
    if (!res.ok || !data.id || !data.token || !data.updatedAt) {
      setMessage(data.error ?? "The draft could not be saved.");
      return;
    }
    setDraftId(data.id);
    setToken(data.token);
    setUpdatedAt(data.updatedAt);
    setStep(2);
  }

  async function findComps() {
    if (!draftId || !updatedAt) return;
    setPending(true);
    setMessage(null);
    const res = await fetch(`/api/agent/cma/studio/${draftId}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        expectedUpdatedAt: updatedAt,
        radiusKm: Number(radiusKm),
        soldAgeDays: Number(soldDays),
        expand,
      }),
    });
    const data = (await res.json()) as {
      error?: string;
      updatedAt?: string;
      expansionNote?: string;
      selectedComps?: CmaSelectedComp[];
    };
    setPending(false);
    if (res.status === 409) {
      setMessage("Report revision changed. Reload this draft before searching again.");
      return;
    }
    if (!res.ok || !data.updatedAt) {
      setMessage(data.error ?? "Comparable search is unavailable.");
      return;
    }
    setUpdatedAt(data.updatedAt);
    setComps(data.selectedComps ?? []);
    setExpansion(data.expansionNote ?? null);
  }

  async function saveEdits() {
    if (!draftId || !updatedAt) return;
    setPending(true);
    const priceNumber = price.trim() === "" ? null : Number(price);
    const res = await fetch(`/api/agent/cma/studio/${draftId}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        expectedUpdatedAt: updatedAt,
        selectedComps: comps,
        recommendedListPrice: priceNumber,
        recommendationNote: note.trim() || null,
        leadId,
      }),
    });
    const data = (await res.json()) as { error?: string; updatedAt?: string };
    setPending(false);
    if (res.status === 409) {
      setMessage("Report revision changed. Another device saved a newer draft.");
      return;
    }
    if (!res.ok || !data.updatedAt) {
      setMessage(data.error ?? "The draft could not be saved.");
      return;
    }
    setUpdatedAt(data.updatedAt);
    setMessage("Draft saved.");
  }

  async function loadBrand() {
    if (!draftId) return;
    const res = await fetch(`/api/agent/cma/studio/${draftId}`);
    if (!res.ok) return;
    const data = (await res.json()) as { brand?: Brand };
    if (data.brand) setBrand(data.brand);
  }

  return (
    <div className="space-y-5">
      <ol className="grid grid-cols-2 gap-2 md:grid-cols-7">
        {STEPS.map((label, index) => (
          <li key={label}>
            <button
              type="button"
              className={`w-full rounded-lg px-2 py-3 text-left text-xs ${index === step ? "bg-[#1c1917] text-white" : "bg-white text-[#1c1917]/70"}`}
              onClick={() => setStep(index)}
            >
              <span className="block text-[10px] uppercase tracking-wide text-[#0f766e]">0{index + 1}</span>
              {label}
            </button>
          </li>
        ))}
      </ol>

      {step === 0 ? (
        <section className="space-y-4 rounded-2xl bg-white p-5 shadow-sm">
          <h2 className="text-xl text-[#1c1917]">Choose the subject property</h2>
          <div className="grid gap-3 md:grid-cols-3">
            {(
              [
                ["MLS", "Search MLS", "Active and historical listings"],
                ["HISTORICAL", "Search by address", "A previous listing, if one exists"],
                ["MANUAL", "Add manually", "Never written into the MLS inventory"],
              ] as const
            ).map(([value, title, copy]) => (
              <button
                key={value}
                type="button"
                className={`rounded-xl border p-4 text-left ${origin === value ? "border-[#0f766e] bg-[#f0fdfa]" : "border-[#1c1917]/10"}`}
                onClick={() => {
                  setOrigin(value);
                  setSelected(null);
                }}
              >
                <span className="block font-medium">{title}</span>
                <span className="mt-1 block text-sm text-[#1c1917]/60">{copy}</span>
              </button>
            ))}
          </div>
          {origin === "MANUAL" ? (
            <p className="text-sm text-[#1c1917]/70">Continue to enter the homeowner or agent-observed details.</p>
          ) : (
            <div className="flex gap-2">
              <input className="min-w-0 flex-1 rounded-lg border border-[#1c1917]/15 px-3 py-2" value={query} placeholder="MLS number, street, or postal code" onChange={(event) => setQuery(event.target.value)} />
              <button type="button" className="rounded-lg bg-[#0f766e] px-4 py-2 text-white" onClick={() => void searchProperties()}>Search</button>
            </div>
          )}
          <ul className="space-y-2">
            {hits.map((hit) => (
              <li key={hit.mlsNumber}>
                <button type="button" className={`w-full rounded-xl border px-3 py-3 text-left ${selected?.mlsNumber === hit.mlsNumber ? "border-[#0f766e]" : "border-[#1c1917]/10"}`} onClick={() => choose(hit)}>
                  <span className="font-medium">{hit.addressLine}, {hit.city}</span>
                  <span className="mt-1 block text-sm text-[#1c1917]/60">
                    {hit.mlsNumber} · {hit.status}
                    {hit.status === "SOLD" && hit.soldPrice != null ? ` · Sold ${money(hit.soldPrice)}` : ` · Asking ${money(hit.listPrice)}`}
                  </span>
                </button>
              </li>
            ))}
          </ul>
          <button type="button" className="rounded-lg bg-[#1c1917] px-4 py-2 text-white disabled:opacity-40" disabled={origin !== "MANUAL" && !selected} onClick={() => setStep(1)}>Continue</button>
        </section>
      ) : null}

      {step === 1 ? (
        <section className="grid gap-4 rounded-2xl bg-white p-5 shadow-sm md:grid-cols-2">
          <label className="text-sm">Address<input className="mt-1 w-full rounded-lg border px-3 py-2" value={addressLine} onChange={(event) => setAddressLine(event.target.value)} /></label>
          <label className="text-sm">City<input className="mt-1 w-full rounded-lg border px-3 py-2" value={city} onChange={(event) => setCity(event.target.value)} /></label>
          <label className="text-sm">Category
            <select className="mt-1 w-full rounded-lg border px-3 py-2" value={propertyType} onChange={(event) => setPropertyType(event.target.value as (typeof STUDIO_PROPERTY_TYPES)[number])}>
              {STUDIO_PROPERTY_TYPES.map((type) => <option key={type}>{type}</option>)}
            </select>
          </label>
          <label className="text-sm">Bedrooms<input className="mt-1 w-full rounded-lg border px-3 py-2" value={beds} placeholder="Unknown" onChange={(event) => setBeds(event.target.value)} /></label>
          <label className="text-sm">Bathrooms<input className="mt-1 w-full rounded-lg border px-3 py-2" value={baths} placeholder="Unknown" onChange={(event) => setBaths(event.target.value)} /></label>
          <label className="text-sm">Latitude<input className="mt-1 w-full rounded-lg border px-3 py-2" value={lat} onChange={(event) => setLat(event.target.value)} /></label>
          <label className="text-sm">Longitude<input className="mt-1 w-full rounded-lg border px-3 py-2" value={lng} onChange={(event) => setLng(event.target.value)} /></label>
          <div className="flex items-end gap-2">
            <button type="button" className="rounded-lg border px-4 py-2" onClick={() => setStep(0)}>Back</button>
            <button type="button" className="rounded-lg bg-[#0f766e] px-4 py-2 text-white" disabled={pending} onClick={() => void saveDraft()}>Save draft</button>
          </div>
        </section>
      ) : null}

      {step === 2 && draftId ? (
        <section className="space-y-4 rounded-2xl bg-white p-5 shadow-sm">
          <div className="flex flex-wrap gap-3">
            <label className="text-sm">Radius km<input className="mt-1 w-24 rounded-lg border px-3 py-2" value={radiusKm} onChange={(event) => setRadiusKm(event.target.value)} /></label>
            <label className="text-sm">Sold within days<input className="mt-1 w-24 rounded-lg border px-3 py-2" value={soldDays} onChange={(event) => setSoldDays(event.target.value)} /></label>
            <label className="flex items-end gap-2 text-sm"><input type="checkbox" checked={expand} onChange={(event) => setExpand(event.target.checked)} /> Allow expansion</label>
            <button type="button" className="self-end rounded-lg bg-[#0f766e] px-4 py-2 text-white" onClick={() => void findComps()}>Find comparables</button>
          </div>
          {expansion ? <p className="text-sm text-[#1c1917]/70">{expansion}</p> : null}
          {Number.isFinite(Number(lat)) ? (
            <CmaRadiusMap
              lat={Number(lat)}
              lng={Number(lng)}
              markers={comps.flatMap((comp) =>
                Number.isFinite(comp.property.lat)
                  ? [{ lat: comp.property.lat, lng: comp.property.lng, role: comp.role, label: `${comp.role} ${comp.property.addressLine}` }]
                  : [],
              )}
            />
          ) : null}
          <CompList title="Sold evidence" items={sold} />
          <CompList title="Active and conditional competition" items={competition} />
          <button type="button" className="rounded-lg bg-[#1c1917] px-4 py-2 text-white" onClick={() => setStep(3)}>Review adjustments</button>
        </section>
      ) : null}

      {step === 3 ? (
        <section className="space-y-3 rounded-2xl bg-white p-5 shadow-sm">
          {comps.map((comp, index) => (
            <article key={comp.mlsNumber} className="rounded-xl border border-[#1c1917]/10 p-3">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <p className="font-medium">{comp.property.addressLine}</p>
                  <p className="text-sm text-[#1c1917]/60">
                    {comp.role === "SOLD"
                      ? soldEvidencePrice(comp) != null
                        ? `Sold ${money(soldEvidencePrice(comp))}`
                        : "Sold price unavailable"
                      : `Asking ${money(comp.property.listPrice)}`}
                    {" · "}{comp.distanceKm} km
                  </p>
                </div>
                <button type="button" className="text-sm text-[#0f766e]" onClick={() => setComps(comps.filter((_, item) => item !== index))}>Remove</button>
              </div>
              {comp.role === "SOLD" ? (
                <div className="mt-3 grid gap-2 md:grid-cols-2">
                  <input className="rounded-lg border px-3 py-2 text-sm" placeholder="Adjustment dollars" value={comp.adjustmentAmount ?? ""} onChange={(event) => {
                    const next = [...comps];
                    const amount = event.target.value.trim() === "" ? undefined : Number(event.target.value);
                    next[index] = { ...comp, adjustmentAmount: amount };
                    setComps(next);
                  }} />
                  <input className="rounded-lg border px-3 py-2 text-sm" placeholder="Reason required" value={comp.adjustmentReason ?? ""} onChange={(event) => {
                    const next = [...comps];
                    next[index] = { ...comp, adjustmentReason: event.target.value };
                    setComps(next);
                  }} />
                </div>
              ) : null}
            </article>
          ))}
          <button type="button" className="rounded-lg bg-[#0f766e] px-4 py-2 text-white" onClick={() => { void saveEdits(); setStep(4); }}>Save and price</button>
        </section>
      ) : null}

      {step === 4 ? (
        <section className="space-y-4 rounded-2xl bg-white p-5 shadow-sm">
          <h2 className="text-xl">Valuation</h2>
          {evidence.quality === "INSUFFICIENT" ? (
            <p className="rounded-xl bg-[#f4f1ea] p-4 text-sm">{evidence.note} You can still record a recommendation. No automated value will be shown.</p>
          ) : (
            <dl className="grid gap-3 md:grid-cols-3">
              <Stat label="Sold comparables" value={String(evidence.soldCount)} />
              <Stat label="Median sold" value={money(evidence.median)} />
              <Stat label="Indicated range" value={`${money(evidence.indicatedLow)} – ${money(evidence.indicatedHigh)}`} />
              <Stat label="Price per sqft" value={evidence.pricePerSqft != null ? money(evidence.pricePerSqft) : "Not enough size data"} />
              <Stat label="Evidence" value={evidence.quality} />
            </dl>
          )}
          <p className="text-sm text-[#1c1917]/70">{evidence.note}</p>
          <label className="block text-sm">Recommended list price
            <input className="mt-1 w-full rounded-lg border px-3 py-2" value={price} onChange={(event) => setPrice(event.target.value)} />
          </label>
          <label className="block text-sm">Reasoning
            <textarea className="mt-1 w-full rounded-lg border px-3 py-2" rows={4} value={note} onChange={(event) => setNote(event.target.value)} />
          </label>
          <button type="button" className="rounded-lg bg-[#0f766e] px-4 py-2 text-white" onClick={() => { void saveEdits(); setStep(5); void loadBrand(); }}>Save and preview</button>
        </section>
      ) : null}

      {step === 5 ? (
        <section className="overflow-hidden rounded-2xl bg-white shadow-sm" style={{ borderTop: `6px solid ${brand?.primaryColor ?? "#0f766e"}` }}>
          <div className="bg-[#1c1917] px-6 py-8 text-white">
            <p className="text-xs uppercase tracking-[0.2em] text-white/70">{brand?.displayName ?? "Workspace brand"}</p>
            <h2 className="mt-2 text-3xl">{addressLine || "Subject property"}</h2>
            <p className="mt-1 text-white/70">{city}</p>
          </div>
          <div className="space-y-3 px-6 py-6 text-sm">
            <p>{evidence.quality === "INSUFFICIENT" ? evidence.note : `Indicated range ${money(evidence.indicatedLow)} – ${money(evidence.indicatedHigh)}.`}</p>
            <p>Agent recommendation: {price.trim() ? money(Number(price)) : "Not set"}.</p>
            <p>{note || "No recommendation note yet."}</p>
            <p className="text-[#1c1917]/60">Market analysis for discussion only. This is not an appraisal or a guaranteed selling price.</p>
          </div>
          <button type="button" className="m-6 rounded-lg bg-[#1c1917] px-4 py-2 text-white" onClick={() => setStep(6)}>Continue to delivery</button>
        </section>
      ) : null}

      {step === 6 && token ? (
        <section className="space-y-4 rounded-2xl bg-white p-5 shadow-sm">
          <h2 className="text-xl">Deliver</h2>
          <p className="text-sm">Share link <span className="font-medium">/cma/{token}</span>. The public page uses this workspace’s branding and refuses a revoked report.</p>
          <div className="flex flex-wrap gap-2">
            <a className="rounded-lg border px-4 py-2 text-sm" href={`/cma/${token}`} target="_blank" rel="noreferrer">Open branded report</a>
            <button type="button" className="rounded-lg border px-4 py-2 text-sm" onClick={() => void navigator.clipboard.writeText(`${window.location.origin}/cma/${token}`)}>Copy link</button>
            <a className="rounded-lg border px-4 py-2 text-sm" href={`/api/mobile/v2/cma/${draftId}/pdf`}>Download PDF</a>
          </div>
          <div className="flex gap-2">
            <input className="min-w-0 flex-1 rounded-lg border px-3 py-2 text-sm" placeholder="Search a CRM client" value={clientQuery} onChange={(event) => setClientQuery(event.target.value)} />
            <button type="button" className="rounded-lg bg-[#0f766e] px-4 py-2 text-sm text-white" onClick={() => void searchClients()}>Find client</button>
          </div>
          <ul className="space-y-2 text-sm">
            {clients.map((client) => (
              <li key={client.id}>
                <button type="button" className="rounded-lg border px-3 py-2" onClick={() => { setLeadId(client.id); setMessage(`Client selected: ${client.name ?? client.phone ?? client.email ?? "lead"}`); }}>
                  {client.name ?? "Unnamed"} · {client.email ?? client.phone ?? "No email"}
                </button>
              </li>
            ))}
          </ul>
          <p className="text-sm text-[#1c1917]/60">Email sends only after you confirm on the saved report. PDF generation still depends on the rendering account.</p>
        </section>
      ) : null}

      {message ? <p className="text-sm text-[#1c1917]/70">{message}</p> : null}
      {pending ? <p className="text-sm text-[#1c1917]/50">Working…</p> : null}
    </div>
  );
}

function CompList({ title, items }: { title: string; items: CmaSelectedComp[] }) {
  return (
    <div>
      <h3 className="text-sm font-medium">{title}</h3>
      {items.length === 0 ? <p className="text-sm text-[#1c1917]/50">None in this search.</p> : (
        <ul className="mt-2 space-y-2">
          {items.map((comp) => (
            <li key={comp.mlsNumber} className="rounded-lg bg-[#f7f5f1] px-3 py-2 text-sm">
              {comp.property.addressLine} · {comp.role === "SOLD" ? (comp.property.soldPrice ? `Sold ${money(comp.property.soldPrice)}` : "Sold price unavailable") : `Asking ${money(comp.property.listPrice)}`}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-xl bg-[#f7f5f1] p-3">
      <dt className="text-xs uppercase tracking-wide text-[#1c1917]/50">{label}</dt>
      <dd className="mt-1 text-lg">{value}</dd>
    </div>
  );
}
