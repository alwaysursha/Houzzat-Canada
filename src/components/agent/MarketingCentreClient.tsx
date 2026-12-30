"use client";

import { useCallback, useEffect, useMemo, useState } from "react";

type StepDraft = {
  channel: "EMAIL" | "SMS";
  delayMinutes: number;
  subject: string;
  body: string;
};

type Campaign = {
  id: string;
  name: string;
  status: string;
  channel: "EMAIL" | "SMS" | "COMBINED";
  steps: Array<{
    id: string;
    position: number;
    channel: "EMAIL" | "SMS";
    delayMinutes: number;
    subject: string | null;
    body: string;
  }>;
  _count?: { enrollments: number };
  enrollments?: Array<{
    id: string;
    status: string;
    leadId: string;
    lead: {
      id: string;
      prospectName: string | null;
      customer: { name: string | null; email: string | null } | null;
    };
  }>;
};

type Control = {
  paused: boolean;
  globalPaused: boolean;
  enabled: boolean;
};

const emptyStep = (channel: "EMAIL" | "SMS"): StepDraft => ({
  channel,
  delayMinutes: 0,
  subject: "",
  body: "",
});

export function MarketingCentreClient() {
  const [campaigns, setCampaigns] = useState<Campaign[]>([]);
  const [control, setControl] = useState<Control | null>(null);
  const [history, setHistory] = useState<Array<{ id: string; summary: string; createdAt: string }>>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [selected, setSelected] = useState<Campaign | null>(null);
  const [name, setName] = useState("");
  const [channel, setChannel] = useState<"EMAIL" | "SMS" | "COMBINED">("EMAIL");
  const [steps, setSteps] = useState<StepDraft[]>([emptyStep("EMAIL")]);
  const [leadId, setLeadId] = useState("");
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    const [campaignRes, historyRes] = await Promise.all([
      fetch("/api/agent/marketing/campaigns"),
      fetch("/api/agent/marketing/history"),
    ]);
    const campaignBody = (await campaignRes.json()) as {
      ok?: boolean;
      campaigns?: Campaign[];
      control?: Control;
      error?: string;
    };
    const historyBody = (await historyRes.json()) as {
      history?: Array<{ id: string; summary: string; createdAt: string }>;
    };
    if (!campaignRes.ok) {
      setError(campaignBody.error ?? "Unable to load Marketing Centre");
      return;
    }
    setCampaigns(campaignBody.campaigns ?? []);
    setControl(campaignBody.control ?? null);
    setHistory(historyBody.history ?? []);
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    if (!selectedId) {
      setSelected(null);
      return;
    }
    void (async () => {
      const response = await fetch(`/api/agent/marketing/campaigns/${selectedId}`);
      const body = (await response.json()) as { campaign?: Campaign; error?: string };
      if (response.ok && body.campaign) setSelected(body.campaign);
      else setError(body.error ?? "Unable to load campaign");
    })();
  }, [selectedId]);

  const defaultStepChannel = useMemo<"EMAIL" | "SMS">(
    () => (channel === "SMS" ? "SMS" : "EMAIL"),
    [channel],
  );

  async function createCampaign() {
    setBusy(true);
    setError(null);
    setMessage(null);
    const response = await fetch("/api/agent/marketing/campaigns", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name, channel, steps }),
    });
    const body = (await response.json()) as { campaign?: Campaign; error?: string };
    setBusy(false);
    if (!response.ok) {
      setError(body.error ?? "Unable to create campaign");
      return;
    }
    setName("");
    setSteps([emptyStep(defaultStepChannel)]);
    setMessage("Campaign saved as draft. Activate it when you are ready to send.");
    await load();
    if (body.campaign) setSelectedId(body.campaign.id);
  }

  async function patchCampaign(status: "ACTIVE" | "PAUSED" | "ARCHIVED") {
    if (!selectedId) return;
    setBusy(true);
    setError(null);
    const response = await fetch(`/api/agent/marketing/campaigns/${selectedId}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ status }),
    });
    const body = (await response.json()) as { error?: string };
    setBusy(false);
    if (!response.ok) {
      setError(body.error ?? "Unable to update campaign");
      return;
    }
    await load();
    setSelectedId(selectedId);
  }

  async function enroll() {
    if (!selectedId || !leadId.trim()) return;
    setBusy(true);
    setError(null);
    const response = await fetch(
      `/api/agent/marketing/campaigns/${selectedId}/enroll`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ leadId: leadId.trim() }),
      },
    );
    const body = (await response.json()) as { error?: string };
    setBusy(false);
    if (!response.ok) {
      setError(body.error ?? "Unable to enroll lead");
      return;
    }
    setLeadId("");
    setMessage("Lead enrolled. Messages send only after the campaign is active.");
    setSelectedId(selectedId);
    await load();
  }

  async function testSend(stepPosition: number) {
    if (!selectedId) return;
    setBusy(true);
    setError(null);
    const response = await fetch(
      `/api/agent/marketing/campaigns/${selectedId}/test-send`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ stepPosition }),
      },
    );
    const body = (await response.json()) as { error?: string; to?: string };
    setBusy(false);
    if (!response.ok) {
      setError(body.error ?? "Test send failed");
      return;
    }
    setMessage(`Test sent to designated contact ${body.to ?? ""}`.trim());
  }

  async function togglePause() {
    if (!control) return;
    setBusy(true);
    const response = await fetch("/api/agent/marketing/pause", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ paused: !control.paused }),
    });
    setBusy(false);
    if (!response.ok) {
      const body = (await response.json()) as { error?: string };
      setError(body.error ?? "Unable to update workspace pause");
      return;
    }
    await load();
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="font-display text-3xl text-ink sm:text-4xl">
            Marketing & Automation
          </h1>
          <p className="mt-1 max-w-2xl text-sm text-slate-600">
            Build email, SMS, or combined drips. New campaigns stay in draft
            until you activate them. Existing leads are never enrolled
            automatically.
          </p>
        </div>
        <button
          type="button"
          onClick={() => void togglePause()}
          disabled={busy || !control}
          className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-semibold text-slate-800"
        >
          {control?.paused ? "Resume workspace sending" : "Pause workspace sending"}
        </button>
      </div>

      {control?.globalPaused ? (
        <p className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-900">
          Master Admin has paused marketing for all workspaces.
        </p>
      ) : null}
      {control?.paused ? (
        <p className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-900">
          This workspace is paused. Scheduled messages will wait.
        </p>
      ) : null}
      {error ? <p className="text-sm text-red-700">{error}</p> : null}
      {message ? <p className="text-sm text-emerald-800">{message}</p> : null}

      <section className="rounded-xl border border-slate-200 bg-white p-4">
        <h2 className="text-sm font-semibold text-slate-900">New campaign</h2>
        <div className="mt-3 grid gap-3 sm:grid-cols-2">
          <input
            value={name}
            onChange={(event) => setName(event.target.value)}
            placeholder="Campaign name"
            className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
          />
          <select
            value={channel}
            onChange={(event) => {
              const next = event.target.value as typeof channel;
              setChannel(next);
              setSteps([emptyStep(next === "SMS" ? "SMS" : "EMAIL")]);
            }}
            className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
          >
            <option value="EMAIL">Auto Email</option>
            <option value="SMS">Auto Text</option>
            <option value="COMBINED">Combined email and SMS</option>
          </select>
        </div>
        <div className="mt-4 space-y-3">
          {steps.map((step, index) => (
            <div key={index} className="rounded-lg border border-slate-200 p-3">
              <div className="flex flex-wrap gap-2">
                {channel === "COMBINED" ? (
                  <select
                    value={step.channel}
                    onChange={(event) => {
                      const next = [...steps];
                      next[index] = {
                        ...step,
                        channel: event.target.value as "EMAIL" | "SMS",
                      };
                      setSteps(next);
                    }}
                    className="rounded-lg border border-slate-300 px-2 py-1 text-sm"
                  >
                    <option value="EMAIL">Email</option>
                    <option value="SMS">SMS</option>
                  </select>
                ) : (
                  <span className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                    {step.channel}
                  </span>
                )}
                <label className="text-xs text-slate-600">
                  Delay minutes
                  <input
                    type="number"
                    min={0}
                    value={step.delayMinutes}
                    onChange={(event) => {
                      const next = [...steps];
                      next[index] = {
                        ...step,
                        delayMinutes: Number(event.target.value),
                      };
                      setSteps(next);
                    }}
                    className="ml-2 w-24 rounded-lg border border-slate-300 px-2 py-1 text-sm"
                  />
                </label>
              </div>
              {step.channel === "EMAIL" ? (
                <input
                  value={step.subject}
                  onChange={(event) => {
                    const next = [...steps];
                    next[index] = { ...step, subject: event.target.value };
                    setSteps(next);
                  }}
                  placeholder="Subject"
                  className="mt-2 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
              ) : null}
              <textarea
                value={step.body}
                onChange={(event) => {
                  const next = [...steps];
                  next[index] = { ...step, body: event.target.value };
                  setSteps(next);
                }}
                placeholder="Message"
                rows={4}
                className="mt-2 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
          ))}
        </div>
        <div className="mt-3 flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => setSteps([...steps, emptyStep(defaultStepChannel)])}
            className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
          >
            Add step
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={() => void createCampaign()}
            className="rounded-lg bg-slate-900 px-3 py-2 text-sm font-semibold text-white"
          >
            Save draft
          </button>
        </div>
      </section>

      <section className="grid gap-4 lg:grid-cols-[280px_1fr]">
        <div className="rounded-xl border border-slate-200 bg-white p-3">
          <h2 className="px-1 text-sm font-semibold text-slate-900">Campaigns</h2>
          <ul className="mt-2 space-y-1">
            {campaigns.map((campaign) => (
              <li key={campaign.id}>
                <button
                  type="button"
                  onClick={() => setSelectedId(campaign.id)}
                  className={`w-full rounded-lg px-3 py-2 text-left text-sm ${
                    selectedId === campaign.id ? "bg-slate-900 text-white" : "hover:bg-slate-50"
                  }`}
                >
                  <span className="block font-medium">{campaign.name}</span>
                  <span className="block text-xs opacity-80">
                    {campaign.status} · {campaign.channel} ·{" "}
                    {campaign._count?.enrollments ?? 0} enrolled
                  </span>
                </button>
              </li>
            ))}
          </ul>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4">
          {selected ? (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2 className="text-lg font-semibold text-slate-900">{selected.name}</h2>
                  <p className="text-sm text-slate-600">
                    {selected.status} · {selected.channel}
                  </p>
                </div>
                <div className="flex flex-wrap gap-2">
                  {selected.status !== "ACTIVE" && selected.status !== "ARCHIVED" ? (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void patchCampaign("ACTIVE")}
                      className="rounded-lg bg-emerald-700 px-3 py-2 text-sm font-semibold text-white"
                    >
                      Activate
                    </button>
                  ) : null}
                  {selected.status === "ACTIVE" ? (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void patchCampaign("PAUSED")}
                      className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
                    >
                      Pause
                    </button>
                  ) : null}
                  {selected.status !== "ARCHIVED" ? (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void patchCampaign("ARCHIVED")}
                      className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
                    >
                      Archive
                    </button>
                  ) : null}
                </div>
              </div>
              <ol className="space-y-2">
                {selected.steps.map((step) => (
                  <li key={step.id} className="rounded-lg border border-slate-200 p-3 text-sm">
                    <div className="flex items-center justify-between gap-2">
                      <p className="font-medium">
                        Step {step.position + 1} · {step.channel} · wait {step.delayMinutes}m
                      </p>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => void testSend(step.position)}
                        className="text-xs font-semibold text-slate-700 underline"
                      >
                        Send test
                      </button>
                    </div>
                    {step.subject ? <p className="mt-1 text-slate-700">{step.subject}</p> : null}
                    <p className="mt-1 whitespace-pre-wrap text-slate-600">{step.body}</p>
                  </li>
                ))}
              </ol>
              {selected.status !== "ARCHIVED" ? (
                <div className="flex flex-wrap gap-2">
                  <input
                    value={leadId}
                    onChange={(event) => setLeadId(event.target.value)}
                    placeholder="Lead ID to enroll"
                    className="min-w-[220px] flex-1 rounded-lg border border-slate-300 px-3 py-2 text-sm"
                  />
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void enroll()}
                    className="rounded-lg bg-slate-900 px-3 py-2 text-sm font-semibold text-white"
                  >
                    Enroll lead
                  </button>
                </div>
              ) : null}
              <ul className="space-y-1 text-sm text-slate-700">
                {(selected.enrollments ?? []).map((enrollment) => (
                  <li key={enrollment.id}>
                    {enrollment.lead.customer?.name ||
                      enrollment.lead.prospectName ||
                      enrollment.leadId}{" "}
                    · {enrollment.status}
                  </li>
                ))}
              </ul>
            </div>
          ) : (
            <p className="text-sm text-slate-600">Select a campaign to manage scheduling, enrollment, and tests.</p>
          )}
        </div>
      </section>

      <section className="rounded-xl border border-slate-200 bg-white p-4">
        <h2 className="text-sm font-semibold text-slate-900">Automation history</h2>
        <ul className="mt-3 space-y-2 text-sm text-slate-700">
          {history.map((event) => (
            <li key={event.id}>
              <span className="text-slate-500">
                {new Date(event.createdAt).toLocaleString()}
              </span>{" "}
              {event.summary}
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}
