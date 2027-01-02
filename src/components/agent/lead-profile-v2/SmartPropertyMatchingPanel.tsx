"use client";

import Link from "next/link";
import { useState } from "react";
import { LeadIntelligenceFollowUp } from "@/components/agent/lead-profile-v2/LeadIntelligenceFollowUp";
import { ListingPhoto } from "@/components/listings/ListingPhoto";
import type { LeadPropertyMatchingPanel } from "@/lib/agent/load-lead-property-matching";

function money(value: number | null) {
  if (value == null) return "Price unavailable";
  return `$${value.toLocaleString("en-CA")}`;
}

function preferenceBits(
  panel: LeadPropertyMatchingPanel,
  origin: "confirmed" | "inferred",
) {
  const prefs = panel.preferences;
  const bits: string[] = [];
  if (prefs.cities.origin === origin && prefs.cities.value.length > 0) {
    bits.push(prefs.cities.value.join(", "));
  }
  if (prefs.communities.origin === origin && prefs.communities.value.length > 0) {
    bits.push(prefs.communities.value.join(", "));
  }
  if (
    prefs.transactionType.origin === origin &&
    prefs.transactionType.value
  ) {
    bits.push(prefs.transactionType.value === "LEASE" ? "Rental" : "Purchase");
  }
  if (prefs.minPrice.origin === origin && prefs.minPrice.value != null) {
    bits.push(`Min ${money(prefs.minPrice.value)}`);
  }
  if (prefs.maxPrice.origin === origin && prefs.maxPrice.value != null) {
    bits.push(`Max ${money(prefs.maxPrice.value)}`);
  }
  if (prefs.propertyTypes.origin === origin && prefs.propertyTypes.value.length > 0) {
    bits.push(prefs.propertyTypes.value.join(", "));
  }
  if (prefs.minBeds.origin === origin && prefs.minBeds.value != null) {
    bits.push(`${prefs.minBeds.value}+ beds`);
  }
  if (prefs.minBaths.origin === origin && prefs.minBaths.value != null) {
    bits.push(`${prefs.minBaths.value}+ baths`);
  }
  if (prefs.minParking.origin === origin && prefs.minParking.value != null) {
    bits.push(`${prefs.minParking.value}+ parking`);
  }
  return bits;
}

export function SmartPropertyMatchingPanel({
  leadId,
  panel,
  loading,
  error,
  consented,
  onComposeEmail,
  onOpenChat,
  onPlanViewing,
}: {
  leadId: string;
  panel: LeadPropertyMatchingPanel | null;
  loading: boolean;
  error: boolean;
  consented: boolean;
  onComposeEmail: () => void;
  onOpenChat: () => void;
  onPlanViewing: () => void;
}) {
  const [notice, setNotice] = useState<string | null>(null);
  const [pendingMls, setPendingMls] = useState<string | null>(null);

  async function addToShortlist(mlsNumber: string) {
    if (panel?.readOnly) return;
    setPendingMls(mlsNumber);
    setNotice(null);
    try {
      const response = await fetch(
        `/api/agent/properties/${encodeURIComponent(mlsNumber)}/saved`,
        { method: "POST" },
      );
      setNotice(
        response.ok
          ? "Added to your shortlist."
          : "Could not add this listing to the shortlist.",
      );
    } catch {
      setNotice("Could not add this listing to the shortlist.");
    } finally {
      setPendingMls(null);
    }
  }

  async function shareListing(mlsNumber: string) {
    if (panel?.readOnly) return;
    setPendingMls(mlsNumber);
    setNotice(null);
    try {
      const response = await fetch("/api/agent/shortlist-email", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          leadId,
          mlsNumbers: [mlsNumber],
          title: "Matching property",
        }),
      });
      if (response.ok) {
        setNotice("Shared through the existing shortlist email.");
        return;
      }
      onComposeEmail();
      setNotice("Opened the existing email composer for this lead.");
    } catch {
      onComposeEmail();
    } finally {
      setPendingMls(null);
    }
  }

  return (
    <section className="rounded-lg border border-[#d7e3ee] bg-white px-4 py-3">
      <div className="mb-3 flex items-start justify-between gap-3">
        <div>
          <h3 className="text-[13px] font-bold text-[#1e2a38]">
            Smart Property Matching
          </h3>
          <p className="mt-1 text-[12px] text-[#64748b]">
            Compatibility uses confirmed preferences first, then observed browsing.
          </p>
        </div>
        {panel?.intent.score != null ? (
          <div className="rounded-md bg-[#f4f8fb] px-2 py-1 text-right">
            <p className="text-[11px] font-semibold uppercase tracking-wide text-[#64748b]">
              Buyer intent
            </p>
            <p className="text-[13px] font-bold text-[#1e2a38]">
              {panel.intent.score}/100 · {panel.intent.classification}
            </p>
          </div>
        ) : (
          <div className="rounded-md bg-[#f8fafc] px-2 py-1 text-right">
            <p className="text-[11px] font-semibold uppercase tracking-wide text-[#64748b]">
              Buyer intent
            </p>
            <p className="text-[13px] font-bold text-[#1e2a38]">
              {panel?.intent.classification ?? "INSUFFICIENT"}
            </p>
          </div>
        )}
      </div>

      {loading ? (
        <p className="text-[12px] text-[#64748b]">Loading matching properties…</p>
      ) : null}
      {error ? (
        <p className="text-[12px] text-[#b45309]">
          Matching could not be loaded for this lead.
        </p>
      ) : null}

      {panel ? (
        <>
          {panel.intent.reasons.length > 0 ? (
            <ul className="mb-3 list-disc space-y-1 pl-4 text-[12px] text-[#475569]">
              {panel.intent.reasons.map((reason) => (
                <li key={reason.key}>
                  {reason.label}
                  {reason.origin === "confirmed" ? " · confirmed" : " · inferred"}
                  {reason.points > 0 ? ` (+${reason.points})` : ""}
                </li>
              ))}
            </ul>
          ) : null}

          <div className="mb-3 grid gap-2 sm:grid-cols-2">
            <div className="rounded-md border border-[#e2e8f0] bg-[#f8fafc] px-3 py-2">
              <p className="text-[11px] font-semibold uppercase tracking-wide text-[#64748b]">
                Confirmed preferences
              </p>
              <p className="mt-1 text-[12px] text-[#1e2a38]">
                {preferenceBits(panel, "confirmed").join(" · ") ||
                  "No confirmed preferences on file"}
              </p>
            </div>
            <div className="rounded-md border border-[#e2e8f0] bg-[#f8fafc] px-3 py-2">
              <p className="text-[11px] font-semibold uppercase tracking-wide text-[#64748b]">
                Inferred preferences
              </p>
              <p className="mt-1 text-[12px] text-[#1e2a38]">
                {preferenceBits(panel, "inferred").join(" · ") ||
                  "No inferred preferences from browsing"}
              </p>
            </div>
          </div>

          {panel.insufficientPreferences ? (
            <p className="text-[12px] text-[#64748b]">
              Not enough confirmed or observed preferences to recommend listings.
            </p>
          ) : null}

          <div className="space-y-3">
            {panel.matches.map((match) => (
              <article
                key={match.mlsNumber}
                className="overflow-hidden rounded-lg border border-[#e2e8f0]"
              >
                <div className="flex gap-3 p-3">
                  <div className="relative h-20 w-28 shrink-0 overflow-hidden rounded-md bg-[#e2e8f0]">
                    {match.photoUrl ? (
                      <ListingPhoto
                        src={match.photoUrl}
                        alt={match.addressLine}
                        fill
                        className="object-cover"
                        sizes="112px"
                      />
                    ) : null}
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <p className="text-[13px] font-semibold text-[#1e2a38]">
                          {match.addressLine}
                        </p>
                        <p className="text-[12px] text-[#64748b]">
                          {match.city}
                          {match.community ? ` · ${match.community}` : ""}
                        </p>
                      </div>
                      <p className="text-[13px] font-bold text-[#0f6b4c]">
                        {match.score}/100
                      </p>
                    </div>
                    <p className="mt-1 text-[12px] text-[#1e2a38]">
                      {money(match.listPrice)}
                      {match.beds != null ? ` · ${match.beds} bed` : ""}
                      {match.baths != null ? ` · ${match.baths} bath` : ""}
                      {match.parkingSpaces != null
                        ? ` · ${match.parkingSpaces} park`
                        : ""}
                    </p>
                    {match.reasons.length > 0 ? (
                      <p className="mt-1 text-[11px] text-[#475569]">
                        {match.reasons.map((reason) => reason.label).join(" · ")}
                      </p>
                    ) : null}
                    {match.mismatches.length > 0 ? (
                      <p className="mt-1 text-[11px] text-[#9a3412]">
                        {match.mismatches.map((reason) => reason.label).join(" · ")}
                      </p>
                    ) : null}
                    <p className="mt-1 text-[11px] text-[#64748b]">
                      {match.engagement.views} view
                      {match.engagement.views === 1 ? "" : "s"}
                      {match.engagement.saved ? " · saved by buyer" : ""}
                    </p>
                    <div className="mt-2 flex flex-wrap gap-2">
                      <Link
                        href={match.href}
                        className="rounded-md border border-[#cbd5e1] px-2 py-1 text-[11px] font-semibold text-[#1e2a38]"
                      >
                        Open property
                      </Link>
                      {panel.readOnly ? null : (
                        <>
                          <button
                            type="button"
                            disabled={pendingMls === match.mlsNumber}
                            onClick={() => void addToShortlist(match.mlsNumber)}
                            className="rounded-md border border-[#cbd5e1] px-2 py-1 text-[11px] font-semibold text-[#1e2a38]"
                          >
                            Add to shortlist
                          </button>
                          <button
                            type="button"
                            disabled={pendingMls === match.mlsNumber || !consented}
                            onClick={() => void shareListing(match.mlsNumber)}
                            className="rounded-md border border-[#cbd5e1] px-2 py-1 text-[11px] font-semibold text-[#1e2a38]"
                          >
                            Share by email
                          </button>
                          <button
                            type="button"
                            onClick={onOpenChat}
                            className="rounded-md border border-[#cbd5e1] px-2 py-1 text-[11px] font-semibold text-[#1e2a38]"
                          >
                            Share in chat
                          </button>
                          <button
                            type="button"
                            onClick={onPlanViewing}
                            className="rounded-md border border-[#cbd5e1] px-2 py-1 text-[11px] font-semibold text-[#1e2a38]"
                          >
                            Plan viewing
                          </button>
                        </>
                      )}
                    </div>
                  </div>
                </div>
              </article>
            ))}
          </div>

          {panel.engagementHistory.length > 0 ? (
            <div className="mt-3">
              <p className="text-[12px] font-semibold text-[#1e2a38]">
                Property engagement history
              </p>
              <ul className="mt-1 space-y-1 text-[12px] text-[#475569]">
                {panel.engagementHistory.map((row) => (
                  <li key={row.mlsNumber}>
                    {row.mlsNumber}: {row.views} view{row.views === 1 ? "" : "s"}
                    {row.saved ? " · saved" : ""}
                  </li>
                ))}
              </ul>
            </div>
          ) : null}

          <div className="mt-3">
            <p className="text-[12px] font-semibold text-[#1e2a38]">
              Recommended next action
            </p>
            <p className="text-[12px] text-[#475569]">{panel.recommendedAction}</p>
            {panel.readOnly ? null : (
              <LeadIntelligenceFollowUp
                leadId={leadId}
                action={panel.recommendedAction}
              />
            )}
          </div>
          {notice ? (
            <p className="mt-2 text-[12px] text-[#0f6b4c]">{notice}</p>
          ) : null}
        </>
      ) : null}
    </section>
  );
}
