"use client";

import { useState } from "react";
import { STUDIO_PROPERTY_TYPES } from "@/lib/cma/studio-subject";

const STEPS = [
  "Subject",
  "Details",
  "Comparables",
  "Review",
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
  postalCode: string | null;
  community: string | null;
};

type Draft = {
  id: string;
  token: string;
  updatedAt: string;
};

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
  const [price, setPrice] = useState("");
  const [draft, setDraft] = useState<Draft | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  async function search() {
    setPending(true);
    setMessage(null);
    const res = await fetch(`/api/agent/cma/studio?q=${encodeURIComponent(query)}`);
    setPending(false);
    if (!res.ok) {
      setMessage("Property search is unavailable.");
      return;
    }
    const data = (await res.json()) as { items: Hit[] };
    setHits(data.items ?? []);
    if ((data.items ?? []).length === 0) {
      setMessage("No authorized listing matched that search.");
    }
  }

  function choose(hit: Hit) {
    setSelected(hit);
    setAddressLine(hit.addressLine);
    setCity(hit.city);
    setLat(String(hit.lat));
    setLng(String(hit.lng));
    setBeds(String(hit.beds));
    setBaths(String(hit.baths));
    if (STUDIO_PROPERTY_TYPES.includes(hit.propertyType as (typeof STUDIO_PROPERTY_TYPES)[number])) {
      setPropertyType(hit.propertyType as (typeof STUDIO_PROPERTY_TYPES)[number]);
    }
    setOrigin(hit.status === "ACTIVE" ? "MLS" : "HISTORICAL");
  }

  async function saveDraft() {
    setPending(true);
    setMessage(null);
    const res = await fetch("/api/agent/cma/studio", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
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
    setDraft({ id: data.id, token: data.token, updatedAt: data.updatedAt });
    setStep(2);
  }

  return (
    <div className="space-y-6">
      <ol className="grid grid-cols-2 gap-2 sm:grid-cols-7">
        {STEPS.map((label, index) => (
          <li
            key={label}
            className={`rounded-md px-2 py-2 text-center text-xs ${
              index === step ? "bg-ink text-white" : "bg-white text-ink/70"
            }`}
          >
            {index + 1}. {label}
          </li>
        ))}
      </ol>

      {step === 0 ? (
        <section className="space-y-4 rounded-lg bg-white p-4">
          <div className="flex flex-wrap gap-2">
            {(["MLS", "HISTORICAL", "MANUAL"] as const).map((value) => (
              <button
                key={value}
                type="button"
                className={`rounded-md px-3 py-2 text-sm ${origin === value ? "bg-ink text-white" : "border border-ink/15"}`}
                onClick={() => {
                  setOrigin(value);
                  setSelected(null);
                }}
              >
                {value === "MLS" ? "Search MLS" : value === "HISTORICAL" ? "Search by address" : "Add manually"}
              </button>
            ))}
          </div>
          {origin === "MANUAL" ? (
            <p className="text-sm text-ink/70">
              This property stays on the CMA. It is not added to the MLS inventory.
            </p>
          ) : (
            <div className="flex gap-2">
              <input
                className="min-w-0 flex-1 rounded-md border border-ink/15 px-3 py-2 text-sm"
                value={query}
                placeholder="MLS number, street, or postal code"
                onChange={(event) => setQuery(event.target.value)}
              />
              <button type="button" className="rounded-md bg-ink px-3 py-2 text-sm text-white" onClick={() => void search()}>
                Search
              </button>
            </div>
          )}
          <ul className="space-y-2">
            {hits.map((hit) => (
              <li key={hit.mlsNumber}>
                <button
                  type="button"
                  className={`w-full rounded-md border px-3 py-2 text-left text-sm ${selected?.mlsNumber === hit.mlsNumber ? "border-ink" : "border-ink/10"}`}
                  onClick={() => choose(hit)}
                >
                  <span className="font-medium">{hit.addressLine}</span>
                  <span className="mt-1 block text-ink/60">
                    {hit.mlsNumber} · {hit.status}
                    {hit.status === "SOLD" && hit.soldPrice
                      ? ` · Sold $${hit.soldPrice.toLocaleString()}`
                      : ` · Asking $${hit.listPrice.toLocaleString()}`}
                  </span>
                </button>
              </li>
            ))}
          </ul>
          <button
            type="button"
            className="rounded-md bg-ink px-4 py-2 text-sm text-white"
            onClick={() => setStep(1)}
            disabled={origin !== "MANUAL" && !selected}
          >
            Continue
          </button>
        </section>
      ) : null}

      {step === 1 ? (
        <section className="space-y-3 rounded-lg bg-white p-4">
          <label className="block text-sm">
            Address
            <input className="mt-1 w-full rounded-md border border-ink/15 px-3 py-2" value={addressLine} onChange={(event) => setAddressLine(event.target.value)} />
          </label>
          <label className="block text-sm">
            City
            <input className="mt-1 w-full rounded-md border border-ink/15 px-3 py-2" value={city} onChange={(event) => setCity(event.target.value)} />
          </label>
          <label className="block text-sm">
            Category
            <select className="mt-1 w-full rounded-md border border-ink/15 px-3 py-2" value={propertyType} onChange={(event) => setPropertyType(event.target.value as (typeof STUDIO_PROPERTY_TYPES)[number])}>
              {STUDIO_PROPERTY_TYPES.map((type) => (
                <option key={type} value={type}>{type}</option>
              ))}
            </select>
          </label>
          <div className="grid grid-cols-2 gap-3">
            <label className="text-sm">
              Bedrooms
              <input className="mt-1 w-full rounded-md border border-ink/15 px-3 py-2" value={beds} placeholder="Unknown" onChange={(event) => setBeds(event.target.value)} />
            </label>
            <label className="text-sm">
              Bathrooms
              <input className="mt-1 w-full rounded-md border border-ink/15 px-3 py-2" value={baths} placeholder="Unknown" onChange={(event) => setBaths(event.target.value)} />
            </label>
            <label className="text-sm">
              Latitude
              <input className="mt-1 w-full rounded-md border border-ink/15 px-3 py-2" value={lat} onChange={(event) => setLat(event.target.value)} />
            </label>
            <label className="text-sm">
              Longitude
              <input className="mt-1 w-full rounded-md border border-ink/15 px-3 py-2" value={lng} onChange={(event) => setLng(event.target.value)} />
            </label>
          </div>
          <div className="flex gap-2">
            <button type="button" className="rounded-md border border-ink/15 px-4 py-2 text-sm" onClick={() => setStep(0)}>Back</button>
            <button type="button" className="rounded-md bg-ink px-4 py-2 text-sm text-white" disabled={pending} onClick={() => void saveDraft()}>
              Save draft
            </button>
          </div>
        </section>
      ) : null}

      {step >= 2 && draft ? (
        <section className="space-y-3 rounded-lg bg-white p-4 text-sm">
          <p>Draft {draft.id} saved for {addressLine}, {city}.</p>
          {step === 4 ? (
            <label className="block">
              Recommended list price
              <input className="mt-1 w-full rounded-md border border-ink/15 px-3 py-2" value={price} onChange={(event) => setPrice(event.target.value)} />
            </label>
          ) : null}
          {step === 5 ? (
            <p>
              Preview uses this saved draft. A valuation is not shown until sold comparables are selected.
              {price ? ` Agent recommendation: $${Number(price).toLocaleString()}.` : ""}
            </p>
          ) : null}
          {step === 6 ? (
            <p>
              Share link: /cma/{draft.token}. PDF generation still depends on the rendering account.
            </p>
          ) : null}
          <div className="flex gap-2">
            <button type="button" className="rounded-md border border-ink/15 px-4 py-2" onClick={() => setStep((value) => Math.max(0, value - 1))}>Back</button>
            {step < 6 ? (
              <button type="button" className="rounded-md bg-ink px-4 py-2 text-white" onClick={() => setStep((value) => value + 1)}>Continue</button>
            ) : null}
          </div>
        </section>
      ) : null}

      {message ? <p className="text-sm text-ink/70">{message}</p> : null}
      {pending ? <p className="text-sm text-ink/60">Working…</p> : null}
    </div>
  );
}
