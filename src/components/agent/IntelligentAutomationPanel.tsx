"use client";

import { useCallback, useEffect, useState } from "react";

type Rule = {
  key: string;
  label: string;
  description: string;
  enabled: boolean;
  delayMinutes: number;
  cooldownMinutes: number;
  createTask: boolean;
  notifyStaff: boolean;
  taskType: "CALL" | "EMAIL" | "TODO";
  dueMinutes: number;
  threshold: number | null;
};

type HistoryRow = {
  id: string;
  ruleKey: string;
  status: string;
  skipReason: string | null;
  taskId: string | null;
  notified: boolean;
  summary: string;
  createdAt: string;
};

type Payload = {
  canConfigure: boolean;
  control: {
    activated: boolean;
    paused: boolean;
    globalPaused: boolean;
    lastWorkerAt: string | Date | null;
    quietHoursStart: number | null;
    quietHoursEnd: number | null;
    timeZone: string;
    maxActionsPerLeadPerDay: number;
    maxActionsPerDay: number;
  };
  rules: Rule[];
  history: HistoryRow[];
};

export function IntelligentAutomationPanel() {
  const [payload, setPayload] = useState<Payload | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    const response = await fetch("/api/agent/marketing/intelligent-automation");
    const body = (await response.json()) as Payload & { error?: string; ok?: boolean };
    if (!response.ok) {
      setError(body.error ?? "Unable to load intelligent automation");
      return;
    }
    setPayload(body);
    setError(null);
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  async function post(body: Record<string, unknown>) {
    setBusy(true);
    const response = await fetch("/api/agent/marketing/intelligent-automation", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    setBusy(false);
    if (!response.ok) {
      setError("Unable to save intelligent automation");
      return;
    }
    await load();
  }

  if (!payload) {
    return (
      <p className="text-sm text-slate-600">
        {error ?? "Loading intelligent automation…"}
      </p>
    );
  }

  const created = payload.history.filter((row) => row.taskId).length;
  const notified = payload.history.filter((row) => row.notified).length;
  const skipped = payload.history.filter((row) => row.status === "SKIPPED").length;
  const failed = payload.history.filter((row) => row.status === "FAILED").length;

  return (
    <div className="space-y-4">
      {error ? <p className="text-sm text-red-700">{error}</p> : null}
      {payload.control.globalPaused ? (
        <p className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-900">
          Master Admin has paused Intelligent Automation. Marketing campaigns are unaffected.
        </p>
      ) : null}
      <section className="rounded-xl border border-slate-200 bg-white p-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-semibold text-slate-900">
              Intelligent Follow-up Automation
            </h2>
            <p className="mt-1 text-sm text-slate-600">
              Rules stay off until this workspace activates automation and enables each rule.
              Customer email and SMS are never sent automatically.
            </p>
          </div>
          {payload.canConfigure ? (
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                disabled={busy}
                onClick={() =>
                  void post({ activated: !payload.control.activated })
                }
                className="rounded-lg bg-slate-900 px-3 py-2 text-sm font-semibold text-white"
              >
                {payload.control.activated ? "Deactivate" : "Activate workspace"}
              </button>
              <button
                type="button"
                disabled={busy || !payload.control.activated}
                onClick={() => void post({ paused: !payload.control.paused })}
                className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
              >
                {payload.control.paused ? "Resume" : "Pause workspace"}
              </button>
            </div>
          ) : null}
        </div>
        <dl className="mt-4 grid gap-3 sm:grid-cols-4">
          <div>
            <dt className="text-xs uppercase tracking-wide text-slate-500">Tasks created</dt>
            <dd className="text-lg font-semibold">{created}</dd>
          </div>
          <div>
            <dt className="text-xs uppercase tracking-wide text-slate-500">Notifications</dt>
            <dd className="text-lg font-semibold">{notified}</dd>
          </div>
          <div>
            <dt className="text-xs uppercase tracking-wide text-slate-500">Skipped</dt>
            <dd className="text-lg font-semibold">{skipped}</dd>
          </div>
          <div>
            <dt className="text-xs uppercase tracking-wide text-slate-500">Failures</dt>
            <dd className="text-lg font-semibold">{failed}</dd>
          </div>
        </dl>
        <p className="mt-3 text-xs text-slate-500">
          Last worker execution:{" "}
          {payload.control.lastWorkerAt
            ? new Date(payload.control.lastWorkerAt).toLocaleString("en-CA")
            : "Not run yet"}
        </p>
      </section>

      {payload.canConfigure ? (
        <section className="rounded-xl border border-slate-200 bg-white p-4">
          <h3 className="text-sm font-semibold text-slate-900">Safety settings</h3>
          <div className="mt-3 grid gap-2 sm:grid-cols-2">
            <label className="text-sm text-slate-700">
              Quiet hours start (minutes)
              <input
                type="number"
                defaultValue={payload.control.quietHoursStart ?? ""}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2"
                onBlur={(event) =>
                  void post({
                    quietHoursStart: event.target.value
                      ? Number(event.target.value)
                      : null,
                  })
                }
              />
            </label>
            <label className="text-sm text-slate-700">
              Quiet hours end (minutes)
              <input
                type="number"
                defaultValue={payload.control.quietHoursEnd ?? ""}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2"
                onBlur={(event) =>
                  void post({
                    quietHoursEnd: event.target.value
                      ? Number(event.target.value)
                      : null,
                  })
                }
              />
            </label>
            <label className="text-sm text-slate-700">
              Max actions per lead per day
              <input
                type="number"
                defaultValue={payload.control.maxActionsPerLeadPerDay}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2"
                onBlur={(event) =>
                  void post({
                    maxActionsPerLeadPerDay: Number(event.target.value),
                  })
                }
              />
            </label>
            <label className="text-sm text-slate-700">
              Max actions per day
              <input
                type="number"
                defaultValue={payload.control.maxActionsPerDay}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2"
                onBlur={(event) =>
                  void post({ maxActionsPerDay: Number(event.target.value) })
                }
              />
            </label>
          </div>
        </section>
      ) : null}

      <section className="space-y-3">
        {payload.rules.map((rule) => (
          <article
            key={rule.key}
            className="rounded-xl border border-slate-200 bg-white p-4"
          >
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <h3 className="text-sm font-semibold text-slate-900">{rule.label}</h3>
                <p className="mt-1 text-sm text-slate-600">{rule.description}</p>
              </div>
              {payload.canConfigure ? (
                <button
                  type="button"
                  disabled={busy}
                  onClick={() =>
                    void post({ rule: { key: rule.key, enabled: !rule.enabled } })
                  }
                  className={`rounded-full px-3 py-1 text-xs font-semibold ${
                    rule.enabled
                      ? "bg-emerald-100 text-emerald-800"
                      : "bg-slate-100 text-slate-700"
                  }`}
                >
                  {rule.enabled ? "Enabled" : "Disabled"}
                </button>
              ) : (
                <span className="text-xs text-slate-500">
                  {rule.enabled ? "Enabled" : "Disabled"}
                </span>
              )}
            </div>
            {payload.canConfigure ? (
              <div className="mt-3 grid gap-2 sm:grid-cols-4">
                <label className="text-xs text-slate-600">
                  Delay (minutes)
                  <input
                    type="number"
                    defaultValue={rule.delayMinutes}
                    className="mt-1 w-full rounded border border-slate-300 px-2 py-1"
                    onBlur={(event) =>
                      void post({
                        rule: {
                          key: rule.key,
                          delayMinutes: Number(event.target.value),
                        },
                      })
                    }
                  />
                </label>
                <label className="text-xs text-slate-600">
                  Cooldown (minutes)
                  <input
                    type="number"
                    defaultValue={rule.cooldownMinutes}
                    className="mt-1 w-full rounded border border-slate-300 px-2 py-1"
                    onBlur={(event) =>
                      void post({
                        rule: {
                          key: rule.key,
                          cooldownMinutes: Number(event.target.value),
                        },
                      })
                    }
                  />
                </label>
                <label className="text-xs text-slate-600">
                  Task type
                  <select
                    defaultValue={rule.taskType}
                    className="mt-1 w-full rounded border border-slate-300 px-2 py-1"
                    onChange={(event) =>
                      void post({
                        rule: { key: rule.key, taskType: event.target.value },
                      })
                    }
                  >
                    <option value="TODO">TODO</option>
                    <option value="CALL">CALL</option>
                    <option value="EMAIL">EMAIL</option>
                  </select>
                </label>
                <label className="flex items-center gap-2 text-xs text-slate-600">
                  <input
                    type="checkbox"
                    defaultChecked={rule.createTask}
                    onChange={(event) =>
                      void post({
                        rule: {
                          key: rule.key,
                          createTask: event.target.checked,
                        },
                      })
                    }
                  />
                  Create CRM task
                </label>
                <label className="flex items-center gap-2 text-xs text-slate-600">
                  <input
                    type="checkbox"
                    defaultChecked={rule.notifyStaff}
                    onChange={(event) =>
                      void post({
                        rule: {
                          key: rule.key,
                          notifyStaff: event.target.checked,
                        },
                      })
                    }
                  />
                  Notify assigned agent
                </label>
              </div>
            ) : null}
          </article>
        ))}
      </section>

      <section className="rounded-xl border border-slate-200 bg-white p-4">
        <h3 className="text-sm font-semibold text-slate-900">Trigger history</h3>
        <ul className="mt-3 divide-y divide-slate-100">
          {payload.history.length === 0 ? (
            <li className="py-6 text-center text-sm text-slate-500">No runs yet.</li>
          ) : (
            payload.history.map((row) => (
              <li key={row.id} className="py-2 text-sm">
                <p className="font-medium text-slate-800">
                  {row.ruleKey} · {row.status}
                  {row.skipReason ? ` · ${row.skipReason}` : ""}
                </p>
                <p className="text-slate-600">{row.summary}</p>
                <p className="text-xs text-slate-500">
                  {new Date(row.createdAt).toLocaleString("en-CA")}
                  {row.taskId ? " · task created" : ""}
                  {row.notified ? " · notification sent" : ""}
                </p>
              </li>
            ))
          )}
        </ul>
      </section>
    </div>
  );
}
