"use client";

import { useEffect, useMemo, useState } from "react";
import {
  PlatformPageHeader,
  PlatformPanel,
} from "@/components/platform/PlatformUi";
import { describeSavedTechnicalAccess } from "@/lib/technical-support/access";

const GRANT_ACTIONS = [
  "EDIT_LEAD",
  "CHANGE_PIPELINE",
  "MANAGE_TASKS",
  "MANAGE_APPOINTMENTS",
  "EDIT_WEBSITE",
  "MODIFY_MARKETING",
  "SEND_COMMUNICATIONS",
] as const;

type AccessMode = "SELECTED" | "ALL_CURRENT" | "ALL_CURRENT_AND_FUTURE";

type Directory = {
  globalDisabled: boolean;
  staff: Array<{
    id: string;
    email: string;
    name: string | null;
    status: string;
    accessScope: string;
    mfaEnabled: boolean;
    workspaceIds: string[];
  }>;
  workspaces: Array<{
    id: string;
    name: string;
    hostname: string | null;
    status: string;
    disabled: boolean;
    testConsumerUserId: string | null;
  }>;
  sessions: Array<{
    id: string;
    hostname: string;
    reason: string;
    expiresAt: string;
    staff: { user: { email: string } };
    workspace: { name: string };
  }>;
  grants: Array<{
    id: string;
    staffId: string;
    workspaceId: string;
    action: string;
    reason: string;
    expiresAt: string;
  }>;
  audit: Array<{
    id: string;
    action: string;
    summary: string;
    hostname: string | null;
    createdAt: string;
  }>;
};

function savedAccessMode(
  staff: Directory["staff"][number],
  workspaces: Directory["workspaces"],
): AccessMode {
  if (staff.accessScope === "ALL_CURRENT_AND_FUTURE") {
    return "ALL_CURRENT_AND_FUTURE";
  }
  const currentIds = workspaces.map((workspace) => workspace.id);
  if (
    currentIds.length > 0 &&
    staff.workspaceIds.length === currentIds.length &&
    currentIds.every((id) => staff.workspaceIds.includes(id))
  ) {
    return "ALL_CURRENT";
  }
  return "SELECTED";
}

function StaffWorkspaceAccessEditor({
  staff,
  workspaces,
  onSave,
}: {
  staff: Directory["staff"][number];
  workspaces: Directory["workspaces"];
  onSave: (payload: Record<string, unknown>) => Promise<void>;
}) {
  const currentIds = useMemo(
    () => workspaces.map((workspace) => workspace.id),
    [workspaces],
  );
  const saved = describeSavedTechnicalAccess({
    accessScope: staff.accessScope,
    selectedWorkspaceIds: staff.workspaceIds,
    currentWorkspaceIds: currentIds,
  });
  const [mode, setMode] = useState<AccessMode>(() =>
    savedAccessMode(staff, workspaces),
  );
  const [selectedIds, setSelectedIds] = useState<string[]>(staff.workspaceIds);
  const [query, setQuery] = useState("");
  const [saving, setSaving] = useState(false);

  const filteredWorkspaces = workspaces.filter((workspace) => {
    const haystack = `${workspace.name} ${workspace.hostname ?? ""} ${workspace.id}`
      .toLowerCase();
    return haystack.includes(query.trim().toLowerCase());
  });

  const draftSelectedCount =
    mode === "SELECTED"
      ? selectedIds.length
      : workspaces.length;
  const dirty =
    mode !== savedAccessMode(staff, workspaces) ||
    (mode === "SELECTED" &&
      (selectedIds.length !== staff.workspaceIds.length ||
        selectedIds.some((id) => !staff.workspaceIds.includes(id))));

  async function save() {
    const accessScope =
      mode === "ALL_CURRENT_AND_FUTURE" ? "ALL_CURRENT_AND_FUTURE" : "SELECTED";
    const workspaceIds =
      mode === "ALL_CURRENT"
        ? currentIds
        : mode === "SELECTED"
          ? selectedIds
          : [];
    const broad =
      mode === "ALL_CURRENT" || mode === "ALL_CURRENT_AND_FUTURE";
    if (broad) {
      const confirmed = window.confirm(
        mode === "ALL_CURRENT_AND_FUTURE"
          ? "Authorize this technician for all current and future workspaces?"
          : "Authorize this technician for all current workspaces? Future tenants will stay excluded.",
      );
      if (!confirmed) return;
    }
    setSaving(true);
    try {
      await onSave({
        action: "set_access",
        staffId: staff.id,
        accessScope,
        workspaceIds,
        confirmBroadAccess: broad,
      });
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="mt-3 space-y-3 rounded-lg border border-slate-800 bg-slate-950/40 p-3">
      <p className="text-xs text-slate-300">
        Saved authorization: {saved.label}
        {saved.selectedCount > 0 || saved.label !== "All current and future workspaces"
          ? ` · ${saved.selectedCount} selected`
          : ""}
      </p>
      <fieldset className="space-y-2">
        <legend className="text-xs font-medium text-slate-200">
          Workspace authorization
        </legend>
        {(
          [
            ["SELECTED", "Selected workspaces only"],
            ["ALL_CURRENT", "All current workspaces"],
            ["ALL_CURRENT_AND_FUTURE", "All current and future workspaces"],
          ] as const
        ).map(([value, label]) => (
          <label key={value} className="flex items-center gap-2 text-sm text-slate-200">
            <input
              type="radio"
              name={`access-mode-${staff.id}`}
              checked={mode === value}
              onChange={() => {
                setMode(value);
                if (value === "SELECTED" && mode !== "SELECTED") {
                  setSelectedIds(staff.workspaceIds);
                }
              }}
            />
            {label}
          </label>
        ))}
      </fieldset>
      {mode === "SELECTED" ? (
        <div className="space-y-2">
          <input
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Search workspaces"
            className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm"
          />
          <p className="text-xs text-slate-400">{selectedIds.length} selected</p>
          <div className="max-h-48 space-y-1 overflow-y-auto rounded-lg border border-slate-800 p-2">
            {filteredWorkspaces.map((workspace) => {
              const checked = selectedIds.includes(workspace.id);
              return (
                <label
                  key={workspace.id}
                  className="flex items-start gap-2 text-sm text-slate-200"
                >
                  <input
                    type="checkbox"
                    checked={checked}
                    onChange={() =>
                      setSelectedIds((current) =>
                        checked
                          ? current.filter((id) => id !== workspace.id)
                          : [...current, workspace.id],
                      )
                    }
                  />
                  <span>
                    {workspace.name}
                    <span className="block text-xs text-slate-400">
                      {workspace.hostname ?? "No hostname"}
                    </span>
                  </span>
                </label>
              );
            })}
            {filteredWorkspaces.length === 0 ? (
              <p className="text-xs text-slate-500">No matching workspaces.</p>
            ) : null}
          </div>
          <button
            type="button"
            className="rounded-lg border border-slate-700 px-3 py-1.5 text-xs"
            onClick={() => setSelectedIds([])}
          >
            Clear all workspace access
          </button>
        </div>
      ) : (
        <p className="text-xs text-slate-400">
          {draftSelectedCount} current workspace
          {draftSelectedCount === 1 ? "" : "s"} will be authorized after save.
          {mode === "ALL_CURRENT"
            ? " Future tenants stay excluded."
            : " Future tenants will be included."}
        </p>
      )}
      <button
        type="button"
        disabled={!dirty || saving}
        className="rounded-lg bg-emerald-500 px-3 py-2 text-sm font-medium text-slate-950 disabled:opacity-50"
        onClick={() => void save()}
      >
        {saving ? "Saving…" : "Save authorization"}
      </button>
    </div>
  );
}

export function TechnicalAccessAdmin() {
  const [data, setData] = useState<Directory | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [email, setEmail] = useState("");
  const [name, setName] = useState("");
  const [password, setPassword] = useState("");
  const [grantStaffId, setGrantStaffId] = useState("");
  const [grantWorkspaceId, setGrantWorkspaceId] = useState("");
  const [grantAction, setGrantAction] = useState<(typeof GRANT_ACTIONS)[number]>(
    "EDIT_LEAD",
  );
  const [grantReason, setGrantReason] = useState("");

  async function reload() {
    const res = await fetch("/api/platform/v1/technical-access", {
      cache: "no-store",
    });
    const body = (await res.json()) as { ok?: boolean; data?: Directory; message?: string };
    if (!res.ok || !body.data) {
      setError(body.message ?? "Unable to load technical access.");
      return;
    }
    setData(body.data);
  }

  useEffect(() => {
    void reload();
  }, []);

  async function post(payload: Record<string, unknown>) {
    setError(null);
    const res = await fetch("/api/platform/v1/technical-access", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
    const body = (await res.json()) as { ok?: boolean; message?: string };
    if (!res.ok) {
      setError(body.message ?? "Request failed.");
      return;
    }
    await reload();
  }

  return (
    <>
      <PlatformPageHeader
        title="Technical Access & Support"
        description="Provision individual technical staff, authorize workspaces, grant temporary modifications, and revoke sessions."
      />
      {error ? <p className="mb-4 text-sm text-rose-300">{error}</p> : null}
      {!data ? (
        <p className="text-sm text-slate-400">Loading…</p>
      ) : (
        <div className="space-y-6">
          <PlatformPanel title="Emergency access">
            <p className="text-sm text-slate-300">
              Global technical access is {data.globalDisabled ? "disabled" : "enabled"}.
            </p>
            <button
              type="button"
              className="mt-3 rounded-lg bg-emerald-500 px-3 py-2 text-sm font-medium text-slate-950"
              onClick={() =>
                void post({
                  action: "set_global_disabled",
                  disabled: !data.globalDisabled,
                })
              }
            >
              {data.globalDisabled ? "Enable technical access" : "Disable all technical access"}
            </button>
          </PlatformPanel>

          <PlatformPanel title="Create technical staff">
            <div className="grid gap-3 sm:grid-cols-3">
              <input
                value={name}
                onChange={(event) => setName(event.target.value)}
                placeholder="Name"
                className="rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm"
              />
              <input
                value={email}
                onChange={(event) => setEmail(event.target.value)}
                placeholder="Email"
                className="rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm"
              />
              <input
                value={password}
                onChange={(event) => setPassword(event.target.value)}
                placeholder="Temporary password"
                type="password"
                className="rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm"
              />
            </div>
            <button
              type="button"
              className="mt-3 rounded-lg bg-emerald-500 px-3 py-2 text-sm font-medium text-slate-950"
              onClick={() =>
                void post({ action: "create_staff", email, name, password })
              }
            >
              Create staff account
            </button>
          </PlatformPanel>

          <PlatformPanel title="Technical staff directory">
            <div className="space-y-4">
              {data.staff.map((staff) => (
                <div key={staff.id} className="rounded-lg border border-slate-800 p-3">
                  <p className="font-medium text-white">
                    {staff.name || staff.email} · {staff.status}
                  </p>
                  <p className="text-xs text-slate-400">
                    {staff.email} · MFA {staff.mfaEnabled ? "enabled" : "pending"} ·{" "}
                    {staff.accessScope}
                  </p>
                  <div className="mt-3 flex flex-wrap gap-2">
                    <button
                      type="button"
                      className="rounded-lg border border-slate-700 px-3 py-1.5 text-xs"
                      onClick={() =>
                        void post({
                          action: "disable_staff",
                          staffId: staff.id,
                          disabled: staff.status === "ACTIVE",
                        })
                      }
                    >
                      {staff.status === "ACTIVE" ? "Disable" : "Enable"}
                    </button>
                    <button
                      type="button"
                      className="rounded-lg border border-slate-700 px-3 py-1.5 text-xs"
                      onClick={() => {
                        const confirmed = window.confirm(
                          `Reset MFA for ${staff.email}? This revokes active support sessions and requires authenticator setup again.`,
                        );
                        if (!confirmed) return;
                        void post({
                          action: "reset_mfa",
                          staffId: staff.id,
                          confirmReset: true,
                        });
                      }}
                    >
                      Reset MFA
                    </button>
                  </div>
                  <StaffWorkspaceAccessEditor
                    key={`${staff.id}:${staff.accessScope}:${staff.workspaceIds.join(",")}`}
                    staff={staff}
                    workspaces={data.workspaces}
                    onSave={post}
                  />
                </div>
              ))}
            </div>
          </PlatformPanel>

          <PlatformPanel title="Workspaces">
            <div className="space-y-3">
              {data.workspaces.map((workspace) => (
                <div
                  key={workspace.id}
                  className="flex flex-col gap-2 rounded-lg border border-slate-800 p-3 sm:flex-row sm:items-center sm:justify-between"
                >
                  <div>
                    <p className="text-sm text-white">{workspace.name}</p>
                    <p className="text-xs text-slate-400">
                      {workspace.hostname ?? "No hostname"} · {workspace.status}
                    </p>
                  </div>
                  <button
                    type="button"
                    className="rounded-lg border border-slate-700 px-3 py-1.5 text-xs"
                    onClick={() =>
                      void post({
                        action: "set_workspace_disabled",
                        workspaceId: workspace.id,
                        disabled: !workspace.disabled,
                      })
                    }
                  >
                    {workspace.disabled ? "Enable workspace access" : "Disable workspace access"}
                  </button>
                </div>
              ))}
            </div>
          </PlatformPanel>

          <PlatformPanel title="Temporary modification grants">
            <div className="grid gap-3 sm:grid-cols-2">
              <select
                value={grantStaffId}
                onChange={(event) => setGrantStaffId(event.target.value)}
                className="rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm"
              >
                <option value="">Technician</option>
                {data.staff.map((staff) => (
                  <option key={staff.id} value={staff.id}>
                    {staff.email}
                  </option>
                ))}
              </select>
              <select
                value={grantWorkspaceId}
                onChange={(event) => setGrantWorkspaceId(event.target.value)}
                className="rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm"
              >
                <option value="">Workspace</option>
                {data.workspaces.map((workspace) => (
                  <option key={workspace.id} value={workspace.id}>
                    {workspace.name}
                  </option>
                ))}
              </select>
              <select
                value={grantAction}
                onChange={(event) =>
                  setGrantAction(event.target.value as (typeof GRANT_ACTIONS)[number])
                }
                className="rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm"
              >
                {GRANT_ACTIONS.map((action) => (
                  <option key={action} value={action}>
                    {action}
                  </option>
                ))}
              </select>
              <input
                value={grantReason}
                onChange={(event) => setGrantReason(event.target.value)}
                placeholder="Reason"
                className="rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm"
              />
            </div>
            <button
              type="button"
              className="mt-3 rounded-lg bg-emerald-500 px-3 py-2 text-sm font-medium text-slate-950"
              onClick={() =>
                void post({
                  action: "grant",
                  staffId: grantStaffId,
                  workspaceId: grantWorkspaceId,
                  grantAction,
                  reason: grantReason,
                })
              }
            >
              Grant for one hour
            </button>
            <div className="mt-4 space-y-2">
              {data.grants.map((grant) => (
                <div key={grant.id} className="flex items-center justify-between text-sm">
                  <span>
                    {grant.action} · {grant.reason}
                  </span>
                  <button
                    type="button"
                    className="text-xs text-rose-300"
                    onClick={() => void post({ action: "revoke_grant", grantId: grant.id })}
                  >
                    Revoke
                  </button>
                </div>
              ))}
            </div>
          </PlatformPanel>

          <PlatformPanel title="Active sessions">
            <div className="space-y-2">
              {data.sessions.map((session) => (
                <div key={session.id} className="flex items-center justify-between text-sm">
                  <span>
                    {session.staff.user.email} · {session.workspace.name} · {session.hostname}
                  </span>
                  <button
                    type="button"
                    className="text-xs text-rose-300"
                    onClick={() =>
                      void post({ action: "revoke_session", sessionId: session.id })
                    }
                  >
                    Revoke
                  </button>
                </div>
              ))}
            </div>
          </PlatformPanel>

          <PlatformPanel title="Technical access audit">
            <div className="space-y-2 text-sm text-slate-300">
              {data.audit.map((event) => (
                <p key={event.id}>
                  {event.createdAt} · {event.action} · {event.summary}
                  {event.hostname ? ` · ${event.hostname}` : ""}
                </p>
              ))}
            </div>
          </PlatformPanel>
        </div>
      )}
    </>
  );
}
