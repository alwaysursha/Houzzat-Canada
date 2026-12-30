"use client";

import { useEffect, useState } from "react";

type Enrollment = {
  id: string;
  status: string;
  campaign: { id: string; name: string; status: string; channel: string };
};

type HistoryEvent = {
  id: string;
  summary: string;
  createdAt: string;
};

type CampaignOption = {
  id: string;
  name: string;
  status: string;
};

export function LeadProfileV2MarketingPanel({ leadId }: { leadId: string }) {
  const [enrollments, setEnrollments] = useState<Enrollment[]>([]);
  const [history, setHistory] = useState<HistoryEvent[]>([]);
  const [campaigns, setCampaigns] = useState<CampaignOption[]>([]);
  const [campaignId, setCampaignId] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function load() {
    const [leadRes, campaignRes] = await Promise.all([
      fetch(`/api/agent/leads/${encodeURIComponent(leadId)}/marketing`),
      fetch("/api/agent/marketing/campaigns"),
    ]);
    const leadBody = (await leadRes.json()) as {
      enrollments?: Enrollment[];
      history?: HistoryEvent[];
      error?: string;
    };
    const campaignBody = (await campaignRes.json()) as {
      campaigns?: CampaignOption[];
    };
    if (!leadRes.ok) {
      setError(leadBody.error ?? "Unable to load marketing history");
      return;
    }
    setEnrollments(leadBody.enrollments ?? []);
    setHistory(leadBody.history ?? []);
    setCampaigns(
      (campaignBody.campaigns ?? []).filter(
        (campaign) => campaign.status !== "ARCHIVED",
      ),
    );
  }

  useEffect(() => {
    void load();
  }, [leadId]);

  async function enroll() {
    if (!campaignId) return;
    setBusy(true);
    setError(null);
    const response = await fetch(
      `/api/agent/marketing/campaigns/${encodeURIComponent(campaignId)}/enroll`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ leadId }),
      },
    );
    const body = (await response.json()) as { error?: string };
    setBusy(false);
    if (!response.ok) {
      setError(body.error ?? "Unable to enroll lead");
      return;
    }
    await load();
  }

  async function exitEnrollment(enrollmentId: string) {
    setBusy(true);
    setError(null);
    const response = await fetch(
      `/api/agent/marketing/enrollments/${encodeURIComponent(enrollmentId)}/exit`,
      { method: "POST" },
    );
    setBusy(false);
    if (!response.ok) {
      const body = (await response.json()) as { error?: string };
      setError(body.error ?? "Unable to exit campaign");
      return;
    }
    await load();
  }

  return (
    <section className="rounded-lg border border-[#e2e8f0] bg-white px-4 py-3">
      <h3 className="mb-3 text-[13px] font-bold text-[#1e2a38]">
        Marketing automation
      </h3>
      {error ? <p className="mb-2 text-[13px] text-[#94a3b8]">{error}</p> : null}
      {campaigns.length > 0 ? (
        <div className="mb-3 flex flex-wrap gap-2">
          <select
            value={campaignId}
            onChange={(event) => setCampaignId(event.target.value)}
            className="min-w-[180px] flex-1 rounded-md border border-[#d8dee6] px-2 py-1.5 text-[13px]"
          >
            <option value="">Enroll in campaign</option>
            {campaigns.map((campaign) => (
              <option key={campaign.id} value={campaign.id}>
                {campaign.name} · {campaign.status}
              </option>
            ))}
          </select>
          <button
            type="button"
            disabled={busy || !campaignId}
            onClick={() => void enroll()}
            className="rounded-md bg-[#1e2a38] px-3 py-1.5 text-[12px] font-semibold text-white"
          >
            Enroll
          </button>
        </div>
      ) : null}
      {enrollments.length === 0 ? (
        <p className="text-[13px] text-[#475569]">No campaign enrollments</p>
      ) : (
        <ul className="space-y-1 text-[13px] text-[#475569]">
          {enrollments.map((enrollment) => (
            <li key={enrollment.id} className="flex items-center justify-between gap-2">
              <span>
                {enrollment.campaign.name} · {enrollment.status} ·{" "}
                {enrollment.campaign.channel}
              </span>
              {enrollment.status === "ACTIVE" || enrollment.status === "PAUSED" ? (
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void exitEnrollment(enrollment.id)}
                  className="text-[12px] font-semibold text-[#2b6cb0]"
                >
                  Exit
                </button>
              ) : null}
            </li>
          ))}
        </ul>
      )}
      {history.length > 0 ? (
        <ul className="mt-3 space-y-1 text-[12px] text-[#64748b]">
          {history.slice(0, 8).map((event) => (
            <li key={event.id}>{event.summary}</li>
          ))}
        </ul>
      ) : null}
    </section>
  );
}
