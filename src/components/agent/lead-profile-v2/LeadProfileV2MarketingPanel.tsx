"use client";

import { useEffect, useState } from "react";

type Enrollment = {
  id: string;
  status: string;
  campaignVersion: number;
  enrollReason: string | null;
  enrolledAt: string;
  nextRunAt: string | null;
  currentStepPosition: number;
  exitReason: string | null;
  campaign: { id: string; name: string; status: string; channel: string };
  currentStep?: { position: number; channel: string; subject: string | null } | null;
  nextStep?: { position: number; channel: string } | null;
  deliveries?: Array<{
    id: string;
    status: string;
    channel: string;
    skipReason: string | null;
    sentAt: string | null;
    step: { position: number; subject: string | null; body: string };
  }>;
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
  const [leadStatus, setLeadStatus] = useState<string | null>(null);
  const [campaignId, setCampaignId] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function load() {
    const [leadRes, campaignRes] = await Promise.all([
      fetch(`/api/agent/leads/${encodeURIComponent(leadId)}/marketing`),
      fetch("/api/agent/marketing/campaigns"),
    ]);
    const leadBody = (await leadRes.json()) as {
      lead?: { status: string };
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
    setLeadStatus(leadBody.lead?.status ?? null);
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

  async function postEnrollment(enrollmentId: string, action: "pause" | "resume" | "exit") {
    setBusy(true);
    setError(null);
    const response = await fetch(
      `/api/agent/marketing/enrollments/${encodeURIComponent(enrollmentId)}/${action}`,
      { method: "POST" },
    );
    setBusy(false);
    if (!response.ok) {
      const body = (await response.json()) as { error?: string };
      setError(body.error ?? "Unable to update campaign");
      return;
    }
    await load();
  }

  const active = enrollments.find(
    (enrollment) => enrollment.status === "ACTIVE" || enrollment.status === "PAUSED",
  );

  return (
    <section className="rounded-lg border border-[#e2e8f0] bg-white px-4 py-3">
      <h3 className="mb-3 text-[13px] font-bold text-[#1e2a38]">
        Marketing automation
      </h3>
      {error ? <p className="mb-2 text-[13px] text-[#94a3b8]">{error}</p> : null}
      <p className="mb-3 text-[12px] text-[#64748b]">
        Pipeline: {leadStatus ?? "Unknown"}
        {active
          ? ` · ${active.campaign.name} v${active.campaignVersion} · ${active.status}`
          : " · No active campaign"}
      </p>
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
        <ul className="space-y-3 text-[13px] text-[#475569]">
          {enrollments.map((enrollment) => (
            <li key={enrollment.id} className="rounded-md border border-[#e2e8f0] p-2">
              <div className="flex items-center justify-between gap-2">
                <span>
                  {enrollment.campaign.name} · {enrollment.status} · v
                  {enrollment.campaignVersion}
                </span>
                <span className="flex gap-2">
                  {enrollment.status === "ACTIVE" ? (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void postEnrollment(enrollment.id, "pause")}
                      className="text-[12px] font-semibold text-[#2b6cb0]"
                    >
                      Pause
                    </button>
                  ) : null}
                  {enrollment.status === "PAUSED" ? (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void postEnrollment(enrollment.id, "resume")}
                      className="text-[12px] font-semibold text-[#2b6cb0]"
                    >
                      Resume
                    </button>
                  ) : null}
                  {enrollment.status === "ACTIVE" || enrollment.status === "PAUSED" ? (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void postEnrollment(enrollment.id, "exit")}
                      className="text-[12px] font-semibold text-[#2b6cb0]"
                    >
                      Exit
                    </button>
                  ) : null}
                </span>
              </div>
              <p className="mt-1 text-[12px] text-[#64748b]">
                Enrolled {new Date(enrollment.enrolledAt).toLocaleString()}
                {enrollment.enrollReason ? ` · ${enrollment.enrollReason}` : ""}
                {enrollment.currentStep
                  ? ` · current step ${enrollment.currentStep.position + 1}`
                  : ""}
                {enrollment.nextRunAt
                  ? ` · next ${new Date(enrollment.nextRunAt).toLocaleString()}`
                  : ""}
                {enrollment.exitReason ? ` · exit ${enrollment.exitReason}` : ""}
              </p>
              {(enrollment.deliveries ?? []).length > 0 ? (
                <ul className="mt-2 space-y-1 text-[12px] text-[#64748b]">
                  {enrollment.deliveries?.map((delivery) => (
                    <li key={delivery.id}>
                      {delivery.channel === "EMAIL" ? "AUTO EMAIL" : delivery.channel === "SMS" ? "AUTO TEXT" : "TASK"}{" "}
                      · step {delivery.step.position + 1} · {delivery.status}
                      {delivery.skipReason ? ` · ${delivery.skipReason}` : ""}
                      {delivery.step.subject ? ` · ${delivery.step.subject}` : ""}
                    </li>
                  ))}
                </ul>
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
