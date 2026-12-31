"use client";

import { useEffect, useState } from "react";
import { AgentLeadPicker, type AgentLeadPickerRow } from "@/components/agent/properties/AgentLeadPicker";
import { AgentListingPriceLines } from "@/components/agent/properties/AgentListingPriceLines";
import { AgentShortlistButton } from "@/components/agent/properties/AgentShortlistButton";
import {
  formatAgentListingAddress,
  formatAgentListingBeds,
} from "@/lib/agent/properties/transaction-price";
import type {
  AgentListingCard,
  AgentPropertyDetail,
} from "@/lib/agent/properties/types";

function formatPhone(value: string): string {
  const digits = value.replace(/\D/g, "");
  if (digits.length === 10) {
    return `(${digits.slice(0, 3)}) ${digits.slice(3, 6)}-${digits.slice(6)}`;
  }
  if (digits.length === 11 && digits.startsWith("1")) {
    return `(${digits.slice(1, 4)}) ${digits.slice(4, 7)}-${digits.slice(7)}`;
  }
  return value;
}

export function AgentPropertyDetailModal({
  listing,
  saved,
  pending,
  onClose,
  onToggleShortlist,
  onAddToViewing,
}: {
  listing: AgentListingCard;
  saved: boolean;
  pending: boolean;
  onClose: () => void;
  onToggleShortlist: (mls: string) => void;
  onAddToViewing: (mls: string) => void;
}) {
  const [detail, setDetail] = useState<AgentPropertyDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [actionsOpen, setActionsOpen] = useState(false);
  const [emailOpen, setEmailOpen] = useState(false);
  const [messageOpen, setMessageOpen] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const [actionBusy, setActionBusy] = useState(false);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [photoIndex, setPhotoIndex] = useState(0);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError(null);
    setDetail(null);
    setPhotoIndex(0);
    void fetch(`/api/agent/properties/${encodeURIComponent(listing.mlsNumber)}`)
      .then(async (res) => {
        const json = (await res.json()) as {
          ok?: boolean;
          data?: { detail?: AgentPropertyDetail; saved?: boolean };
          error?: string;
        };
        if (cancelled) return;
        if (!res.ok || !json.ok || !json.data?.detail) {
          setError(json.error || "Could not load listing");
          return;
        }
        setDetail(json.data.detail);
      })
      .catch(() => {
        if (!cancelled) setError("Could not load listing");
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [listing.mlsNumber]);

  const photos =
    detail?.imageUrls?.length
      ? detail.imageUrls
      : listing.primaryImageUrl
        ? [listing.primaryImageUrl]
        : [];
  const shareUrl = detail?.shareUrl ?? null;

  async function copyLink() {
    if (!shareUrl) {
      setActionError("Share link is not ready yet.");
      return;
    }
    await navigator.clipboard.writeText(shareUrl);
    setStatusMsg("Listing link copied.");
    setActionsOpen(false);
  }

  async function emailListing(lead: AgentLeadPickerRow, note: string) {
    setActionBusy(true);
    setActionError(null);
    try {
      const res = await fetch("/api/agent/shortlist-email", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          leadId: lead.id,
          mlsNumbers: [listing.mlsNumber],
          note: note.trim() || undefined,
          title: "Listing from your agent",
        }),
      });
      const json = (await res.json()) as { error?: string };
      if (!res.ok) {
        setActionError(json.error || "Could not email listing");
        return;
      }
      setEmailOpen(false);
      setStatusMsg("Listing emailed to the lead.");
    } finally {
      setActionBusy(false);
    }
  }

  async function messageListing(lead: AgentLeadPickerRow) {
    setActionBusy(true);
    setActionError(null);
    try {
      const res = await fetch(
        `/api/agent/leads/${encodeURIComponent(lead.id)}/conversation/listing-share`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            mlsNumber: listing.mlsNumber,
            idempotencyKey: `crm-listing-${listing.mlsNumber}-${lead.id}-${Date.now()}`,
          }),
        },
      );
      const json = (await res.json()) as { error?: string };
      if (!res.ok) {
        setActionError(json.error || "Could not send listing");
        return;
      }
      setMessageOpen(false);
      setStatusMsg("Listing sent in lead chat.");
    } finally {
      setActionBusy(false);
    }
  }

  return (
    <div
      className="fixed inset-0 z-[70] flex items-stretch justify-center bg-ink/45 sm:items-center sm:p-4"
      onClick={onClose}
    >
      <div
        className="flex h-[100dvh] w-full max-w-[1200px] flex-col overflow-hidden bg-mist shadow-2xl sm:h-[92dvh] sm:max-h-[92dvh] sm:rounded-2xl"
        onClick={(event) => event.stopPropagation()}
      >
        <div className="flex shrink-0 items-center justify-between border-b border-line bg-surface px-4 py-3">
          <button
            type="button"
            onClick={onClose}
            className="text-sm font-medium text-ink/70 hover:text-ink"
          >
            Close
          </button>
          <p className="text-sm font-semibold text-ink">Property details</p>
          <AgentShortlistButton
            saved={saved}
            pending={pending}
            compact
            onPress={() => onToggleShortlist(listing.mlsNumber)}
          />
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto">
          <div className="relative aspect-[16/10] bg-ink/5">
            {photos[photoIndex] ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={photos[photoIndex]}
                alt=""
                className="h-full w-full object-cover"
              />
            ) : (
              <div className="flex h-full items-center justify-center text-sm text-ink/40">
                No photo
              </div>
            )}
            {photos.length > 1 ? (
              <div className="absolute inset-x-0 bottom-3 flex justify-center gap-2">
                <button
                  type="button"
                  className="rounded-full bg-surface/90 px-3 py-1 text-xs"
                  onClick={() =>
                    setPhotoIndex((index) =>
                      index === 0 ? photos.length - 1 : index - 1,
                    )
                  }
                >
                  Prev
                </button>
                <button
                  type="button"
                  className="rounded-full bg-surface/90 px-3 py-1 text-xs"
                  onClick={() =>
                    setPhotoIndex((index) => (index + 1) % photos.length)
                  }
                >
                  Next
                </button>
              </div>
            ) : null}
          </div>
          <div className="space-y-5 p-5">
            <div>
              <h1 className="text-xl font-semibold text-ink">
                {formatAgentListingAddress({
                  addressLine: detail?.addressLine ?? listing.addressLine,
                  unitNumber: detail?.unitNumber ?? listing.unitNumber,
                  city: detail?.city ?? listing.city,
                })}
              </h1>
              <p className="mt-1 text-sm text-ink/55">
                {detail?.statusLabel ?? listing.status} ·{" "}
                {detail?.propertyTypeLabel ?? listing.propertyType}
              </p>
            </div>
            <AgentListingPriceLines
              listing={{
                status: detail?.status ?? listing.status,
                transactionType:
                  detail?.transactionType ?? listing.transactionType,
                listPrice: detail?.listPrice ?? listing.listPrice,
                soldPrice: detail?.soldPrice ?? listing.soldPrice,
                soldAt: detail?.soldAt ?? listing.soldAt,
              }}
              detail
            />
            <p className="text-sm text-ink/70">
              {formatAgentListingBeds({
                beds: detail?.beds ?? listing.beds,
                bedsLabel: detail?.bedsLabel ?? listing.bedsLabel,
              })}{" "}
              bed · {detail?.baths ?? listing.baths} bath
              {detail?.parkingSpaces
                ? ` · ${detail.parkingSpaces} parking`
                : ""}
              {detail?.sqftLabel ? ` · ${detail.sqftLabel}` : ""}
            </p>
            <p className="text-xs text-ink/45">
              MLS® #{detail?.mlsNumber ?? listing.mlsNumber}
            </p>
            {loading ? (
              <p className="text-sm text-ink/50">Loading details…</p>
            ) : null}
            {error ? <p className="text-sm text-red-700">{error}</p> : null}
            {statusMsg ? (
              <p className="text-sm text-teal-800">{statusMsg}</p>
            ) : null}
            {detail?.description ? (
              <section>
                <h2 className="mb-2 text-sm font-semibold text-ink">
                  Description
                </h2>
                <p className="whitespace-pre-wrap text-sm leading-6 text-ink/75">
                  {detail.description}
                </p>
              </section>
            ) : null}
            {detail ? (
              <section>
                <h2 className="mb-2 text-sm font-semibold text-ink">
                  Listing facts
                </h2>
                <dl className="grid grid-cols-2 gap-3 text-sm">
                  <div>
                    <dt className="text-ink/45">Days on market</dt>
                    <dd>{detail.daysOnMarket}</dd>
                  </div>
                  {detail.yearBuilt ? (
                    <div>
                      <dt className="text-ink/45">Year built</dt>
                      <dd>{detail.yearBuilt}</dd>
                    </div>
                  ) : null}
                  {detail.taxes != null ? (
                    <div>
                      <dt className="text-ink/45">Taxes</dt>
                      <dd>
                        {new Intl.NumberFormat("en-CA", {
                          style: "currency",
                          currency: "CAD",
                          maximumFractionDigits: 0,
                        }).format(detail.taxes)}
                      </dd>
                    </div>
                  ) : null}
                  {detail.maintenanceFee != null ? (
                    <div>
                      <dt className="text-ink/45">Maintenance</dt>
                      <dd>
                        {new Intl.NumberFormat("en-CA", {
                          style: "currency",
                          currency: "CAD",
                          maximumFractionDigits: 0,
                        }).format(detail.maintenanceFee)}
                      </dd>
                    </div>
                  ) : null}
                </dl>
              </section>
            ) : null}
            {detail?.featureSections?.map((section) =>
              section.rows.length > 0 ? (
                <section key={section.id}>
                  <h2 className="mb-2 text-sm font-semibold text-ink">
                    {section.title}
                  </h2>
                  <dl className="grid gap-2 sm:grid-cols-2">
                    {section.rows.map((row) => (
                      <div key={`${section.id}-${row.label}`}>
                        <dt className="text-xs text-ink/45">{row.label}</dt>
                        <dd className="text-sm text-ink">{row.value}</dd>
                      </div>
                    ))}
                  </dl>
                </section>
              ) : null,
            )}
            {detail &&
            (detail.brokerageName ||
              detail.brokeragePhone ||
              detail.agentName ||
              detail.agentCellPhone) ? (
              <section>
                <h2 className="mb-2 text-sm font-semibold text-ink">
                  Listing brokerage
                </h2>
                {detail.brokerageName ? (
                  <p className="text-sm font-medium text-ink">
                    {detail.brokerageName}
                  </p>
                ) : null}
                {detail.brokeragePhone ? (
                  <p className="text-sm text-ink/70">
                    Brokerage number {formatPhone(detail.brokeragePhone)}
                  </p>
                ) : null}
                {detail.agentName ? (
                  <p className="text-sm text-ink/70">
                    Agent name {detail.agentName}
                  </p>
                ) : null}
                {detail.agentCellPhone ? (
                  <p className="text-sm text-ink/70">
                    Agent cell number {formatPhone(detail.agentCellPhone)}
                  </p>
                ) : null}
              </section>
            ) : null}
            {detail &&
            Number.isFinite(detail.lat) &&
            Number.isFinite(detail.lng) ? (
              <section>
                <h2 className="mb-2 text-sm font-semibold text-ink">Location</h2>
                <p className="text-sm text-ink/70">
                  {detail.city}
                  {detail.community ? ` · ${detail.community}` : ""}
                </p>
              </section>
            ) : null}
            {detail?.mlsDisclaimer ? (
              <p className="text-[11px] leading-5 text-ink/40">
                {detail.mlsDisclaimer}
              </p>
            ) : null}
          </div>
        </div>
        <div className="shrink-0 border-t border-line bg-surface p-4">
          <button
            type="button"
            onClick={() => setActionsOpen((open) => !open)}
            className="w-full rounded-xl bg-teal-700 px-4 py-2.5 text-sm font-semibold text-white"
          >
            Listing actions
          </button>
          {actionsOpen ? (
            <div className="mt-3 grid gap-2">
              <button
                type="button"
                className="rounded-xl border border-line px-3 py-2 text-left text-sm"
                onClick={() => {
                  setActionsOpen(false);
                  setEmailOpen(true);
                }}
              >
                Email listing
              </button>
              <button
                type="button"
                className="rounded-xl border border-line px-3 py-2 text-left text-sm"
                onClick={() => {
                  setActionsOpen(false);
                  setMessageOpen(true);
                }}
              >
                Message listing
              </button>
              <button
                type="button"
                className="rounded-xl border border-line px-3 py-2 text-left text-sm"
                onClick={() => void copyLink()}
              >
                Copy link
              </button>
              <button
                type="button"
                className="rounded-xl border border-line px-3 py-2 text-left text-sm"
                onClick={() => {
                  if (!shareUrl) {
                    setActionError("Share link is not ready yet.");
                    return;
                  }
                  window.open(
                    `https://wa.me/?text=${encodeURIComponent(shareUrl)}`,
                    "_blank",
                    "noopener,noreferrer",
                  );
                  setActionsOpen(false);
                }}
              >
                WhatsApp
              </button>
              <button
                type="button"
                className="rounded-xl border border-line px-3 py-2 text-left text-sm"
                onClick={() => {
                  setActionsOpen(false);
                  onAddToViewing(listing.mlsNumber);
                }}
              >
                Add to viewing
              </button>
            </div>
          ) : null}
        </div>
      </div>
      {emailOpen ? (
        <AgentLeadPicker
          title="Email listing"
          requireEmail
          confirmLabel="Send listing"
          busy={actionBusy}
          error={actionError}
          onClose={() => setEmailOpen(false)}
          onConfirm={(lead, note) => void emailListing(lead, note)}
        />
      ) : null}
      {messageOpen ? (
        <AgentLeadPicker
          title="Message listing"
          confirmLabel="Send in chat"
          busy={actionBusy}
          error={actionError}
          onClose={() => setMessageOpen(false)}
          onConfirm={(lead) => void messageListing(lead)}
        />
      ) : null}
    </div>
  );
}
