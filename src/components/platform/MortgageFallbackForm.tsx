"use client";

import { useState, type FormEvent } from "react";
import { PlatformPanel } from "@/components/platform/PlatformUi";

export function MortgageFallbackForm({
  initialRate,
  updatedAt,
}: {
  initialRate: number | null;
  updatedAt: string | null;
}) {
  const [rate, setRate] = useState(initialRate == null ? "" : String(initialRate));
  const [message, setMessage] = useState("");
  const [pending, setPending] = useState(false);

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setPending(true);
    setMessage("");
    const response = await fetch("/api/platform/v1/mortgage-fallback", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ rate: Number(rate) }),
    });
    const payload = (await response.json().catch(() => null)) as
      | { ok: true; data: { rate: number } }
      | { ok: false; message?: string }
      | null;
    setPending(false);
    if (!response.ok || !payload || payload.ok !== true) {
      setMessage(payload && "message" in payload && payload.message ? payload.message : "Could not save the fallback rate.");
      return;
    }
    setRate(String(payload.data.rate));
    setMessage("Fallback rate saved. Visitors see it only when no verified posted rate is available.");
  }

  return (
    <PlatformPanel title="Fallback rate">
      <form onSubmit={onSubmit} className="max-w-md space-y-3">
        <label className="block text-sm text-slate-300" htmlFor="mortgage-fallback-rate">
          Fallback rate (%)
          <input
            id="mortgage-fallback-rate"
            className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-white"
            inputMode="decimal"
            min="0"
            max="30"
            step="0.01"
            required
            value={rate}
            onChange={(event) => setRate(event.target.value)}
          />
        </label>
        <p className="text-xs leading-5 text-slate-400">
          Labeled fallback. This is not a Bank of Canada observation and it does not replace a rate a
          visitor types in.
        </p>
        {updatedAt ? (
          <p className="text-xs text-slate-500">Last saved {new Date(updatedAt).toLocaleString("en-CA")}</p>
        ) : (
          <p className="text-xs text-slate-500">No fallback rate is saved.</p>
        )}
        <button
          type="submit"
          disabled={pending}
          className="rounded-lg bg-emerald-500 px-4 py-2 text-sm font-semibold text-slate-950 disabled:opacity-60"
        >
          {pending ? "Saving…" : "Save fallback rate"}
        </button>
        {message ? <p className="text-sm text-slate-200">{message}</p> : null}
      </form>
    </PlatformPanel>
  );
}
