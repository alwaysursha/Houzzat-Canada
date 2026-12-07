"use client";

import { useState } from "react";
import Link from "next/link";

const PLANS = [
  { code: "SOLO", label: "Solo" },
  { code: "TEAM", label: "Team" },
  { code: "BROKERAGE", label: "Brokerage" },
] as const;

type PlanCode = (typeof PLANS)[number]["code"];

type ProspectListItem = {
  id: string;
  businessName: string | null;
  contactName: string;
  email: string;
  phone: string | null;
  brokerageName: string | null;
};

type DraftOffer = {
  id: string;
  status: string;
  planCode: string;
  billingCadence: string;
  negotiatedRecurringAmountCents: number;
  setupFeeCents: number;
  includedSeats: number;
  additionalSeats: number;
  workspaceId: string | null;
};

type Envelope<T> = {
  ok: boolean;
  data?: T;
  message?: string;
  code?: string;
};

const fieldClass =
  "mt-1 w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-slate-100";

function money(cents: number): string {
  return `$${(cents / 100).toFixed(2)}`;
}

function hostnameForSlug(slug: string): string | null {
  const normalized = slug.trim().toLowerCase();
  if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(normalized) || normalized.length > 48) {
    return null;
  }
  return `${normalized}.houzzatpro.com`;
}

function isPlanCode(value: string): value is PlanCode {
  return PLANS.some((plan) => plan.code === value);
}

export function PrepareWorkspaceLauncher() {
  const [open, setOpen] = useState(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [prospects, setProspects] = useState<ProspectListItem[]>([]);
  const [offers, setOffers] = useState<DraftOffer[]>([]);
  const [prospectId, setProspectId] = useState("");
  const [offerId, setOfferId] = useState("");
  const [displayName, setDisplayName] = useState("");
  const [slug, setSlug] = useState("");
  const [ownerName, setOwnerName] = useState("");
  const [ownerEmail, setOwnerEmail] = useState("");
  const [ownerPhone, setOwnerPhone] = useState("");
  const [brokerageName, setBrokerageName] = useState("");
  const [brokeragePhone, setBrokeragePhone] = useState("");
  const [planCode, setPlanCode] = useState<PlanCode | "">("");
  const [confirmed, setConfirmed] = useState(false);
  const [prepared, setPrepared] = useState<{
    workspaceId: string;
    hostname: string;
  } | null>(null);

  const hostname = hostnameForSlug(slug);
  const selectedOffer = offers.find((offer) => offer.id === offerId) ?? null;
  const eligibleOffers = offers.filter(
    (offer) => offer.status === "DRAFT" && offer.workspaceId == null,
  );

  async function openForm() {
    setOpen(true);
    setError(null);
    setPrepared(null);
    if (prospects.length > 0) return;
    const response = await fetch("/api/platform/v1/prospects?limit=100", {
      credentials: "same-origin",
    });
    const body = (await response.json()) as Envelope<{ items: ProspectListItem[] }>;
    if (!response.ok || !body.ok || !body.data) {
      setError(body.message ?? "Prospects could not be loaded.");
      return;
    }
    setProspects(body.data.items);
  }

  async function onProspect(nextId: string) {
    setProspectId(nextId);
    setOfferId("");
    setOffers([]);
    setConfirmed(false);
    const prospect = prospects.find((item) => item.id === nextId);
    if (!prospect) return;
    setDisplayName(prospect.businessName?.trim() || "");
    setOwnerName(prospect.contactName);
    setOwnerEmail(prospect.email);
    setOwnerPhone(prospect.phone ?? "");
    setBrokerageName(prospect.brokerageName ?? "");
    const response = await fetch(`/api/platform/v1/prospects/${nextId}`, {
      credentials: "same-origin",
    });
    const body = (await response.json()) as Envelope<{ offers: DraftOffer[] }>;
    if (!response.ok || !body.ok || !body.data) {
      setError(body.message ?? "This prospect could not be loaded.");
      return;
    }
    setError(null);
    setOffers(body.data.offers);
  }

  function onOffer(nextId: string) {
    setOfferId(nextId);
    setConfirmed(false);
    const offer = offers.find((item) => item.id === nextId);
    if (offer && isPlanCode(offer.planCode)) setPlanCode(offer.planCode);
  }

  async function submit() {
    if (pending || !hostname || !planCode) return;
    setPending(true);
    setError(null);
    try {
      const response = await fetch("/api/platform/v1/workspaces/complimentary", {
        method: "POST",
        credentials: "same-origin",
        headers: { "Content-Type": "application/json", Accept: "application/json" },
        body: JSON.stringify({
          prepareBeforePayment: true,
          slug,
          displayName,
          ownerName,
          ownerEmail,
          ownerPhone,
          brokerageName,
          brokeragePhone,
          planCode,
          prospectId: prospectId || null,
          offerId: offerId || null,
        }),
      });
      const body = (await response.json()) as Envelope<{
        workspaceId: string;
        hostname: string;
      }>;
      if (!response.ok || !body.ok || !body.data) {
        setError(body.message ?? "Workspace preparation failed.");
        return;
      }
      setPrepared({ workspaceId: body.data.workspaceId, hostname: body.data.hostname });
    } catch {
      setError("Workspace preparation failed.");
    } finally {
      setPending(false);
    }
  }

  return (
    <>
      <button
        type="button"
        onClick={() => void openForm()}
        className="rounded-lg border border-emerald-700 bg-emerald-950/50 px-3 py-2 text-sm font-medium text-emerald-100 hover:bg-emerald-900/50"
      >
        + Prepare Workspace
      </button>
      {open ? (
        <div className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-slate-950/80 px-4 py-10">
          <div className="w-full max-w-2xl rounded-xl border border-slate-800 bg-[#111827] shadow-xl">
            <div className="flex items-start justify-between gap-4 border-b border-slate-800 px-4 py-3">
              <div>
                <h2 className="text-sm font-semibold text-slate-100">Prepare workspace</h2>
                <p className="mt-1 text-xs text-slate-500">
                  Creates the tenant before payment. No email is sent and no card is charged.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setOpen(false)}
                className="text-sm text-slate-400 hover:text-slate-200"
              >
                Close
              </button>
            </div>
            <form
              className="space-y-4 p-4"
              onSubmit={(event) => {
                event.preventDefault();
                void submit();
              }}
            >
              <label className="block text-xs text-slate-400">
                Existing prospect
                <select
                  value={prospectId}
                  onChange={(event) => void onProspect(event.target.value)}
                  className={fieldClass}
                >
                  <option value="">None</option>
                  {prospects.map((prospect) => (
                    <option key={prospect.id} value={prospect.id}>
                      {prospect.businessName || prospect.contactName} · {prospect.email}
                    </option>
                  ))}
                </select>
              </label>
              <label className="block text-xs text-slate-400">
                Existing draft offer
                <select
                  value={offerId}
                  onChange={(event) => onOffer(event.target.value)}
                  disabled={!prospectId}
                  className={fieldClass}
                >
                  <option value="">Do not link an offer</option>
                  {eligibleOffers.map((offer) => (
                    <option key={offer.id} value={offer.id}>
                      {offer.planCode} · {offer.billingCadence} · {money(offer.negotiatedRecurringAmountCents)}
                    </option>
                  ))}
                </select>
              </label>
              {prospectId && eligibleOffers.length === 0 ? (
                <p className="text-xs text-slate-500">
                  This prospect has no unlinked draft offer. Sending an unlinked offer later creates a separate workspace.
                </p>
              ) : null}
              {selectedOffer ? (
                <dl className="grid gap-2 rounded-lg border border-slate-800 px-3 py-3 text-sm sm:grid-cols-2">
                  <div>
                    <dt className="text-xs text-slate-500">Plan</dt>
                    <dd>{selectedOffer.planCode}</dd>
                  </div>
                  <div>
                    <dt className="text-xs text-slate-500">Billing cadence</dt>
                    <dd>{selectedOffer.billingCadence}</dd>
                  </div>
                  <div>
                    <dt className="text-xs text-slate-500">Negotiated recurring amount</dt>
                    <dd>{money(selectedOffer.negotiatedRecurringAmountCents)}</dd>
                  </div>
                  <div>
                    <dt className="text-xs text-slate-500">Negotiated setup fee</dt>
                    <dd>{money(selectedOffer.setupFeeCents)}</dd>
                  </div>
                  <div>
                    <dt className="text-xs text-slate-500">Included seats</dt>
                    <dd>{selectedOffer.includedSeats}</dd>
                  </div>
                  <div>
                    <dt className="text-xs text-slate-500">Additional seats</dt>
                    <dd>{selectedOffer.additionalSeats}</dd>
                  </div>
                  <div>
                    <dt className="text-xs text-slate-500">Offer status</dt>
                    <dd>{selectedOffer.status}</dd>
                  </div>
                </dl>
              ) : null}
              <div className="grid gap-4 sm:grid-cols-2">
                <label className="block text-xs text-slate-400">
                  Workspace display name
                  <input
                    required
                    value={displayName}
                    onChange={(event) => setDisplayName(event.target.value)}
                    className={fieldClass}
                  />
                </label>
                <label className="block text-xs text-slate-400">
                  Workspace slug
                  <input
                    required
                    value={slug}
                    onChange={(event) => {
                      setSlug(event.target.value.toLowerCase());
                      setConfirmed(false);
                    }}
                    className={fieldClass}
                    autoCapitalize="none"
                    spellCheck={false}
                  />
                </label>
                <label className="block text-xs text-slate-400">
                  Owner name
                  <input
                    required
                    value={ownerName}
                    onChange={(event) => setOwnerName(event.target.value)}
                    className={fieldClass}
                  />
                </label>
                <label className="block text-xs text-slate-400">
                  Owner email
                  <input
                    required
                    type="email"
                    value={ownerEmail}
                    onChange={(event) => setOwnerEmail(event.target.value)}
                    className={fieldClass}
                  />
                </label>
                <label className="block text-xs text-slate-400">
                  Owner cell number
                  <input
                    required
                    type="tel"
                    value={ownerPhone}
                    onChange={(event) => setOwnerPhone(event.target.value)}
                    className={fieldClass}
                  />
                </label>
                <label className="block text-xs text-slate-400">
                  Brokerage name
                  <input
                    required
                    value={brokerageName}
                    onChange={(event) => setBrokerageName(event.target.value)}
                    className={fieldClass}
                  />
                </label>
                <label className="block text-xs text-slate-400">
                  Brokerage telephone number
                  <input
                    required
                    type="tel"
                    value={brokeragePhone}
                    onChange={(event) => setBrokeragePhone(event.target.value)}
                    className={fieldClass}
                  />
                </label>
                <label className="block text-xs text-slate-400">
                  Subscription plan
                  <select
                    required
                    value={planCode}
                    disabled={selectedOffer != null}
                    onChange={(event) => {
                      const next = event.target.value;
                      if (next === "" || isPlanCode(next)) setPlanCode(next);
                    }}
                    className={fieldClass}
                  >
                    <option value="">Select a plan</option>
                    {PLANS.map((plan) => (
                      <option key={plan.code} value={plan.code}>
                        {plan.label}
                      </option>
                    ))}
                  </select>
                </label>
              </div>
              <div className="rounded-lg border border-slate-800 px-3 py-3 text-sm text-slate-300">
                <p className="text-xs uppercase tracking-wide text-slate-500">Platform hostname</p>
                <p className="mt-1 font-medium text-slate-100">
                  {hostname ?? "Enter a valid slug to preview the hostname."}
                </p>
                <p className="mt-2 text-xs text-slate-500">
                  Initial website template: Default. Published templates, including Team Signature,
                  stay on the website setup workflow after the owner activates. This form does not
                  assign them.
                </p>
              </div>
              <label className="flex items-start gap-2 text-sm text-slate-300">
                <input
                  type="checkbox"
                  checked={confirmed}
                  disabled={!hostname}
                  onChange={(event) => setConfirmed(event.target.checked)}
                  className="mt-1"
                />
                I confirm {hostname ?? "the hostname"} before preparing this workspace.
              </label>
              {error ? <p className="text-sm text-red-200">{error}</p> : null}
              {prepared ? (
                <p className="text-sm text-emerald-200">
                  Prepared {prepared.hostname}.{" "}
                  <Link
                    href={`/platform/workspaces/${prepared.workspaceId}`}
                    className="underline"
                  >
                    Open workspace
                  </Link>
                </p>
              ) : null}
              <button
                type="submit"
                disabled={pending || !confirmed || !hostname || !planCode || prepared != null}
                className="rounded-lg border border-emerald-700 px-3 py-2 text-sm text-emerald-100 hover:bg-emerald-950/40 disabled:opacity-60"
              >
                {pending ? "Preparing…" : "Prepare workspace"}
              </button>
            </form>
          </div>
        </div>
      ) : null}
    </>
  );
}
