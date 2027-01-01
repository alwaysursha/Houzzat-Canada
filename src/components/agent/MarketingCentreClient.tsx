"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { IntelligentAutomationPanel } from "@/components/agent/IntelligentAutomationPanel";

type Tab =
  | "overview"
  | "pipeline"
  | "intelligent"
  | "library"
  | "mine"
  | "active"
  | "history"
  | "templates"
  | "analytics"
  | "settings";

type StepDraft = {
  channel: "EMAIL" | "SMS" | "TASK";
  delayMinutes: number;
  subject: string;
  body: string;
};

type Campaign = {
  id: string;
  name: string;
  status: string;
  channel: "EMAIL" | "SMS" | "COMBINED";
  origin?: string;
  libraryKey?: string | null;
  version?: number;
  pipelineStage?: string | null;
  outreachClass?: string;
  steps: Array<{
    id: string;
    position: number;
    channel: "EMAIL" | "SMS" | "TASK";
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

type LibraryItem = {
  libraryKey: string;
  name: string;
  description: string;
  status: string;
  channel: string;
  pipelineStage: string | null;
  intent: string | null;
  triggerKind: string;
  triggerActive: boolean;
  outreachClass: string;
  steps: Array<{
    position: number;
    channel: string;
    delayMinutes: number;
    subject: string | null;
    body: string;
  }>;
};

type Assignment = {
  stage: string;
  intentKey: string;
  mode: string;
  libraryKey: string | null;
  campaignId: string | null;
  enabled: boolean;
};

type Control = {
  paused: boolean;
  globalPaused: boolean;
  enabled: boolean;
  quietHoursStart?: number | null;
  quietHoursEnd?: number | null;
  timeZone?: string;
  maxPerLeadPerDay?: number;
};

const TABS: Array<{ id: Tab; label: string }> = [
  { id: "overview", label: "Overview" },
  { id: "pipeline", label: "Pipeline Automation" },
  { id: "intelligent", label: "Intelligent Automation" },
  { id: "library", label: "HouzzatPRO Campaign Library" },
  { id: "mine", label: "My Campaigns" },
  { id: "active", label: "Active Campaigns" },
  { id: "history", label: "Campaign History" },
  { id: "templates", label: "Templates" },
  { id: "analytics", label: "Analytics & Usage" },
  { id: "settings", label: "Settings" },
];

const STAGE_LABELS: Record<string, string> = {
  NEW_LEAD: "New Lead",
  ATTEMPTED_CONTACT: "Attempted Contact",
  CONTACTED: "Contacted",
  APPT_SET: "Appointment Set",
  APPT_MET: "Appointment Met",
  ACTIVE_CLIENT: "Active Client",
  PENDING_CLIENT: "Pending Client",
  PAST_CLIENT: "Past Client",
  UNSUBSCRIBED: "Unsubscribed",
};

const emptyStep = (channel: "EMAIL" | "SMS" | "TASK"): StepDraft => ({
  channel,
  delayMinutes: 0,
  subject: "",
  body: "",
});

export function MarketingCentreClient() {
  const [tab, setTab] = useState<Tab>("overview");
  const [campaigns, setCampaigns] = useState<Campaign[]>([]);
  const [library, setLibrary] = useState<LibraryItem[]>([]);
  const [assignments, setAssignments] = useState<Assignment[]>([]);
  const [stages, setStages] = useState<string[]>([]);
  const [control, setControl] = useState<Control | null>(null);
  const [history, setHistory] = useState<
    Array<{ id: string; summary: string; createdAt: string }>
  >([]);
  const [analytics, setAnalytics] = useState<{
    campaigns?: Array<{ status: string; _count: { _all: number } }>;
    enrollments?: Array<{ status: string; _count: { _all: number } }>;
    deliveries?: Array<{ channel: string; status: string; _count: { _all: number } }>;
    exclusionReasons?: Record<string, number>;
  } | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [selected, setSelected] = useState<Campaign | null>(null);
  const [previewKey, setPreviewKey] = useState<string | null>(null);
  const [name, setName] = useState("");
  const [channel, setChannel] = useState<"EMAIL" | "SMS" | "COMBINED">("EMAIL");
  const [steps, setSteps] = useState<StepDraft[]>([emptyStep("EMAIL")]);
  const [leadId, setLeadId] = useState("");
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [quietStart, setQuietStart] = useState("");
  const [quietEnd, setQuietEnd] = useState("");
  const [maxPerDay, setMaxPerDay] = useState("3");

  const load = useCallback(async () => {
    const [campaignRes, historyRes, libraryRes, pipelineRes, analyticsRes] =
      await Promise.all([
        fetch("/api/agent/marketing/campaigns"),
        fetch("/api/agent/marketing/history"),
        fetch("/api/agent/marketing/library"),
        fetch("/api/agent/marketing/pipeline"),
        fetch("/api/agent/marketing/analytics"),
      ]);
    const campaignBody = (await campaignRes.json()) as {
      campaigns?: Campaign[];
      control?: Control;
      error?: string;
    };
    const historyBody = (await historyRes.json()) as {
      history?: Array<{ id: string; summary: string; createdAt: string }>;
    };
    const libraryBody = (await libraryRes.json()) as { library?: LibraryItem[] };
    const pipelineBody = (await pipelineRes.json()) as {
      assignments?: Assignment[];
      stages?: string[];
    };
    const analyticsBody = (await analyticsRes.json()) as typeof analytics;
    if (!campaignRes.ok) {
      setError(campaignBody.error ?? "Unable to load Marketing Centre");
      return;
    }
    setCampaigns(campaignBody.campaigns ?? []);
    setControl(campaignBody.control ?? null);
    setHistory(historyBody.history ?? []);
    setLibrary(libraryBody.library ?? []);
    setAssignments(pipelineBody.assignments ?? []);
    setStages(pipelineBody.stages ?? []);
    setAnalytics(analyticsBody);
    if (campaignBody.control) {
      setQuietStart(
        campaignBody.control.quietHoursStart != null
          ? String(campaignBody.control.quietHoursStart)
          : "",
      );
      setQuietEnd(
        campaignBody.control.quietHoursEnd != null
          ? String(campaignBody.control.quietHoursEnd)
          : "",
      );
      setMaxPerDay(String(campaignBody.control.maxPerLeadPerDay ?? 3));
    }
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
  const preview = library.find((item) => item.libraryKey === previewKey) ?? null;
  const activeCampaigns = campaigns.filter((campaign) => campaign.status === "ACTIVE");
  const myCampaigns = campaigns.filter((campaign) => campaign.status !== "ARCHIVED");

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
    if (body.campaign) {
      setSelectedId(body.campaign.id);
      setTab("mine");
    }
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

  async function duplicateSelected() {
    if (!selectedId) return;
    setBusy(true);
    const response = await fetch(
      `/api/agent/marketing/campaigns/${selectedId}/duplicate`,
      { method: "POST" },
    );
    const body = (await response.json()) as { campaign?: Campaign; error?: string };
    setBusy(false);
    if (!response.ok) {
      setError(body.error ?? "Unable to duplicate campaign");
      return;
    }
    await load();
    if (body.campaign) setSelectedId(body.campaign.id);
  }

  async function adopt(libraryKey: string, customize: boolean) {
    setBusy(true);
    setError(null);
    const response = await fetch("/api/agent/marketing/library/adopt", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ libraryKey, customize }),
    });
    const body = (await response.json()) as { campaign?: Campaign; error?: string };
    setBusy(false);
    if (!response.ok) {
      setError(body.error ?? "Unable to add campaign");
      return;
    }
    setMessage(
      customize
        ? "Customized copy saved as draft. Activate it when you are ready."
        : "Library campaign added as a draft. Activate it when you are ready.",
    );
    await load();
    if (body.campaign) {
      setSelectedId(body.campaign.id);
      setTab("mine");
    }
  }

  async function saveAssignment(stage: string, mode: string, value: string) {
    setBusy(true);
    setError(null);
    const response = await fetch("/api/agent/marketing/pipeline", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        stage,
        intentKey: "ANY",
        mode,
        libraryKey: mode === "PLATFORM" ? value : null,
        campaignId: mode === "TENANT" ? value : null,
        enabled: mode !== "NONE",
      }),
    });
    const body = (await response.json()) as { error?: string };
    setBusy(false);
    if (!response.ok) {
      setError(body.error ?? "Unable to save pipeline automation");
      return;
    }
    setMessage(
      "Pipeline automation saved. Historical leads are not enrolled. Activate the campaign before messages can send.",
    );
    await load();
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

  async function saveSettings() {
    setBusy(true);
    const response = await fetch("/api/agent/marketing/settings", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        quietHoursStart: quietStart === "" ? null : Number(quietStart),
        quietHoursEnd: quietEnd === "" ? null : Number(quietEnd),
        maxPerLeadPerDay: Number(maxPerDay) || 3,
      }),
    });
    setBusy(false);
    if (!response.ok) {
      const body = (await response.json()) as { error?: string };
      setError(body.error ?? "Unable to save settings");
      return;
    }
    setMessage("Quiet hours and frequency limits saved.");
    await load();
  }

  function assignmentFor(stage: string) {
    return assignments.find(
      (row) => row.stage === stage && row.intentKey === "ANY",
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="font-display text-3xl text-ink sm:text-4xl">
            Marketing & Automation
          </h1>
          <p className="mt-1 max-w-2xl text-sm text-slate-600">
            Pipeline campaigns stay inactive until you activate them. Existing
            leads are never enrolled automatically. When a lead is Contacted,
            introductory outreach stops and property alerts continue.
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

      <div className="flex gap-2 overflow-x-auto pb-1">
        {TABS.map((item) => (
          <button
            key={item.id}
            type="button"
            onClick={() => setTab(item.id)}
            className={`whitespace-nowrap rounded-full px-3 py-1.5 text-sm ${
              tab === item.id
                ? "bg-slate-900 text-white"
                : "border border-slate-300 bg-white text-slate-700"
            }`}
          >
            {item.label}
          </button>
        ))}
      </div>

      {tab === "intelligent" ? <IntelligentAutomationPanel /> : null}

      {tab === "overview" ? (
        <section className="grid gap-3 sm:grid-cols-3">
          <div className="rounded-xl border border-slate-200 bg-white p-4">
            <p className="text-xs uppercase tracking-wide text-slate-500">Active campaigns</p>
            <p className="mt-2 text-2xl font-semibold">{activeCampaigns.length}</p>
          </div>
          <div className="rounded-xl border border-slate-200 bg-white p-4">
            <p className="text-xs uppercase tracking-wide text-slate-500">Library campaigns</p>
            <p className="mt-2 text-2xl font-semibold">{library.length}</p>
          </div>
          <div className="rounded-xl border border-slate-200 bg-white p-4">
            <p className="text-xs uppercase tracking-wide text-slate-500">Pipeline stages automated</p>
            <p className="mt-2 text-2xl font-semibold">
              {assignments.filter((row) => row.enabled).length}
            </p>
          </div>
          <div className="rounded-xl border border-slate-200 bg-white p-4 sm:col-span-3">
            <h2 className="text-sm font-semibold text-slate-900">What is running</h2>
            <ul className="mt-2 space-y-1 text-sm text-slate-700">
              {activeCampaigns.length === 0 ? (
                <li>No outbound campaigns are active.</li>
              ) : (
                activeCampaigns.map((campaign) => (
                  <li key={campaign.id}>
                    {campaign.name} · {campaign._count?.enrollments ?? 0} enrolled
                  </li>
                ))
              )}
            </ul>
          </div>
        </section>
      ) : null}

      {tab === "pipeline" ? (
        <section className="space-y-3">
          {stages.map((stage) => {
            const current = assignmentFor(stage);
            const recommended = library.filter(
              (item) => item.pipelineStage === stage && item.triggerActive,
            );
            return (
              <div key={stage} className="rounded-xl border border-slate-200 bg-white p-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h2 className="text-sm font-semibold text-slate-900">
                      {STAGE_LABELS[stage] ?? stage}
                    </h2>
                    <p className="text-xs text-slate-500">
                      {stage === "CONTACTED"
                        ? "Introductory and follow-up outreach stops at this stage."
                        : stage === "UNSUBSCRIBED"
                          ? "Marketing enrollment and delivery stop."
                          : "New eligible leads can enroll when this stage has an active campaign."}
                    </p>
                  </div>
                  <select
                    disabled={busy || stage === "UNSUBSCRIBED"}
                    value={
                      current?.mode === "PLATFORM"
                        ? `PLATFORM:${current.libraryKey ?? ""}`
                        : current?.mode === "TENANT"
                          ? `TENANT:${current.campaignId ?? ""}`
                          : "NONE"
                    }
                    onChange={(event) => {
                      const value = event.target.value;
                      if (value === "NONE") {
                        void saveAssignment(stage, "NONE", "");
                        return;
                      }
                      const [mode, id] = value.split(":");
                      void saveAssignment(stage, mode, id);
                    }}
                    className="min-w-[220px] rounded-lg border border-slate-300 px-3 py-2 text-sm"
                  >
                    <option value="NONE">No campaign</option>
                    {recommended.map((item) => (
                      <option key={item.libraryKey} value={`PLATFORM:${item.libraryKey}`}>
                        Recommended: {item.name}
                      </option>
                    ))}
                    {library
                      .filter((item) => item.pipelineStage === stage)
                      .map((item) => (
                        <option key={`all-${item.libraryKey}`} value={`PLATFORM:${item.libraryKey}`}>
                          Library: {item.name}
                        </option>
                      ))}
                    {myCampaigns.map((campaign) => (
                      <option key={campaign.id} value={`TENANT:${campaign.id}`}>
                        My campaign: {campaign.name}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
            );
          })}
        </section>
      ) : null}

      {tab === "library" ? (
        <section className="grid gap-4 lg:grid-cols-[1fr_1fr]">
          <div className="space-y-2">
            {library.map((item) => (
              <button
                key={item.libraryKey}
                type="button"
                onClick={() => setPreviewKey(item.libraryKey)}
                className="w-full rounded-xl border border-slate-200 bg-white p-4 text-left"
              >
                <p className="font-medium text-slate-900">{item.name}</p>
                <p className="mt-1 text-sm text-slate-600">{item.description}</p>
                <p className="mt-2 text-xs text-slate-500">
                  {item.pipelineStage ?? "Manual"} · {item.channel} ·{" "}
                  {item.triggerActive ? "Trigger ready" : "Template only"}
                </p>
              </button>
            ))}
          </div>
          <div className="rounded-xl border border-slate-200 bg-white p-4">
            {preview ? (
              <div className="space-y-3">
                <h2 className="text-lg font-semibold">{preview.name}</h2>
                <p className="text-sm text-slate-600">{preview.description}</p>
                <ol className="space-y-2 text-sm">
                  {preview.steps.map((step) => (
                    <li key={step.position} className="rounded-lg border border-slate-200 p-3">
                      Step {step.position + 1} · {step.channel} · wait {step.delayMinutes}m
                      {step.subject ? <p className="mt-1 font-medium">{step.subject}</p> : null}
                      <p className="mt-1 whitespace-pre-wrap text-slate-600">{step.body}</p>
                    </li>
                  ))}
                </ol>
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void adopt(preview.libraryKey, false)}
                    className="rounded-lg bg-slate-900 px-3 py-2 text-sm font-semibold text-white"
                  >
                    Add as draft
                  </button>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void adopt(preview.libraryKey, true)}
                    className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
                  >
                    Customize copy
                  </button>
                </div>
              </div>
            ) : (
              <p className="text-sm text-slate-600">Select a library campaign to preview it.</p>
            )}
          </div>
        </section>
      ) : null}

      {tab === "mine" || tab === "templates" ? (
        <>
          {tab === "mine" ? (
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
                      <select
                        value={step.channel}
                        onChange={(event) => {
                          const next = [...steps];
                          next[index] = {
                            ...step,
                            channel: event.target.value as StepDraft["channel"],
                          };
                          setSteps(next);
                        }}
                        className="rounded-lg border border-slate-300 px-2 py-1 text-sm"
                      >
                        {channel !== "SMS" ? <option value="EMAIL">Email</option> : null}
                        {channel !== "EMAIL" ? <option value="SMS">SMS</option> : null}
                        <option value="TASK">Internal task</option>
                      </select>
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
                    {step.channel !== "SMS" ? (
                      <input
                        value={step.subject}
                        onChange={(event) => {
                          const next = [...steps];
                          next[index] = { ...step, subject: event.target.value };
                          setSteps(next);
                        }}
                        placeholder={step.channel === "TASK" ? "Task title" : "Subject"}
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
          ) : null}

          <section className="grid gap-4 lg:grid-cols-[280px_1fr]">
            <div className="rounded-xl border border-slate-200 bg-white p-3">
              <h2 className="px-1 text-sm font-semibold text-slate-900">
                {tab === "templates" ? "Campaign templates" : "Campaigns"}
              </h2>
              <ul className="mt-2 space-y-1">
                {(tab === "templates" ? campaigns : myCampaigns).map((campaign) => (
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
                        {campaign.status} · {campaign.channel} · v{campaign.version ?? 1}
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
                        {selected.status} · {selected.channel} · version {selected.version ?? 1}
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
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => void duplicateSelected()}
                        className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
                      >
                        Duplicate
                      </button>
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
                          {step.channel !== "TASK" ? (
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => void testSend(step.position)}
                              className="text-xs font-semibold text-slate-700 underline"
                            >
                              Send test
                            </button>
                          ) : null}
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
                </div>
              ) : (
                <p className="text-sm text-slate-600">
                  Select a campaign to manage scheduling, enrollment, and tests.
                </p>
              )}
            </div>
          </section>
        </>
      ) : null}

      {tab === "active" ? (
        <section className="rounded-xl border border-slate-200 bg-white p-4">
          <h2 className="text-sm font-semibold text-slate-900">Active campaigns</h2>
          <ul className="mt-3 space-y-2 text-sm">
            {activeCampaigns.map((campaign) => (
              <li key={campaign.id} className="rounded-lg border border-slate-200 p-3">
                {campaign.name} · {campaign._count?.enrollments ?? 0} enrolled · version{" "}
                {campaign.version ?? 1}
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      {tab === "history" ? (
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
      ) : null}

      {tab === "analytics" ? (
        <section className="grid gap-3 sm:grid-cols-2">
          <div className="rounded-xl border border-slate-200 bg-white p-4">
            <h2 className="text-sm font-semibold">Enrollments</h2>
            <ul className="mt-2 text-sm text-slate-700">
              {(analytics?.enrollments ?? []).map((row) => (
                <li key={row.status}>
                  {row.status}: {row._count._all}
                </li>
              ))}
            </ul>
          </div>
          <div className="rounded-xl border border-slate-200 bg-white p-4">
            <h2 className="text-sm font-semibold">Deliveries</h2>
            <ul className="mt-2 text-sm text-slate-700">
              {(analytics?.deliveries ?? []).map((row) => (
                <li key={`${row.channel}-${row.status}`}>
                  {row.channel} {row.status}: {row._count._all}
                </li>
              ))}
            </ul>
          </div>
          <div className="rounded-xl border border-slate-200 bg-white p-4 sm:col-span-2">
            <h2 className="text-sm font-semibold">Excluded contacts</h2>
            <ul className="mt-2 text-sm text-slate-700">
              {Object.entries(analytics?.exclusionReasons ?? {}).map(([reason, count]) => (
                <li key={reason}>
                  {reason}: {count}
                </li>
              ))}
            </ul>
          </div>
        </section>
      ) : null}

      {tab === "settings" ? (
        <section className="rounded-xl border border-slate-200 bg-white p-4">
          <h2 className="text-sm font-semibold text-slate-900">Quiet hours and frequency</h2>
          <p className="mt-1 text-sm text-slate-600">
            Minutes from midnight in the workspace time zone. Leave blank to send at any hour.
          </p>
          <div className="mt-3 grid gap-3 sm:grid-cols-3">
            <input
              value={quietStart}
              onChange={(event) => setQuietStart(event.target.value)}
              placeholder="Quiet start, e.g. 1260"
              className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
            <input
              value={quietEnd}
              onChange={(event) => setQuietEnd(event.target.value)}
              placeholder="Quiet end, e.g. 480"
              className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
            <input
              value={maxPerDay}
              onChange={(event) => setMaxPerDay(event.target.value)}
              placeholder="Max messages per lead per day"
              className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
          </div>
          <button
            type="button"
            disabled={busy}
            onClick={() => void saveSettings()}
            className="mt-3 rounded-lg bg-slate-900 px-3 py-2 text-sm font-semibold text-white"
          >
            Save settings
          </button>
        </section>
      ) : null}
    </div>
  );
}
