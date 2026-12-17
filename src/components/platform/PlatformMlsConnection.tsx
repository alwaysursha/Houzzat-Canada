"use client";

import { useEffect, useMemo, useState } from "react";
import { PlatformPanel } from "@/components/platform/PlatformUi";
import type { MlsCredentialField } from "@/lib/listings/mls-providers/catalog";

type Provider = {
  key: string;
  label: string;
  implemented: boolean;
  summary: string;
  credentialFields: MlsCredentialField[];
  supportsIdxVow: boolean;
};

type Organization = { id: string; slug: string; name: string; supportStatus: string };

type Connection = {
  id: string;
  organizationId: string;
  organizationName: string;
  providerKey: string;
  providerImplemented: boolean;
  status: string;
  credentialPresent: boolean;
  capabilities: string[];
  idxAuthorized: boolean;
  vowAuthorized: boolean;
  lastVerifiedAt: string | null;
  providerAuthenticated: boolean;
  listingDataAuthorized: boolean;
  lastSuccessfulAccessAt: string | null;
  lastErrorCode: string | null;
  membershipStatus: string | null;
};

type Catalog = { providers: Provider[]; organizations: Organization[]; connections: Connection[] };
type Envelope<T> = { ok: true; data: T } | { ok: false; message: string };

const FIELD_LABELS: Record<MlsCredentialField, string> = {
  endpointUrl: "API endpoint",
  tokenId: "Token ID",
  bearerToken: "Bearer token",
  apiKey: "API key",
  oauthClientId: "OAuth client ID",
  oauthClientSecret: "OAuth client secret",
};

const CAPABILITIES = ["ACTIVE_LISTINGS", "SOLD", "HISTORY", "OPEN_HOUSES", "MEDIA"] as const;

const SECRET_FIELDS = new Set<MlsCredentialField>(["bearerToken", "apiKey", "oauthClientSecret"]);

export function PlatformMlsConnection({ workspaceId }: { workspaceId: string }) {
  const [catalog, setCatalog] = useState<Catalog | null>(null);
  const [organizationId, setOrganizationId] = useState("");
  const [providerKey, setProviderKey] = useState("proptx");
  const [capabilities, setCapabilities] = useState<string[]>(["ACTIVE_LISTINGS"]);
  const [idxAuthorized, setIdxAuthorized] = useState(false);
  const [vowAuthorized, setVowAuthorized] = useState(false);
  const [credentials, setCredentials] = useState<Record<string, string>>({});
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  const base = `/api/platform/v1/workspaces/${encodeURIComponent(workspaceId)}/data-connections`;

  async function reload() {
    const response = await fetch(base);
    const body = (await response.json()) as Envelope<Catalog>;
    if (!body.ok) {
      setError(body.message);
      return;
    }
    setCatalog(body.data);
    setOrganizationId((current) => current || body.data.organizations[0]?.id || "");
  }

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      const response = await fetch(base);
      const body = (await response.json()) as Envelope<Catalog>;
      if (cancelled) return;
      if (!body.ok) {
        setError(body.message);
        return;
      }
      setCatalog(body.data);
      setOrganizationId((current) => current || body.data.organizations[0]?.id || "");
    })();
    return () => {
      cancelled = true;
    };
  }, [base]);

  const provider = useMemo(
    () => catalog?.providers.find((item) => item.key === providerKey) ?? null,
    [catalog, providerKey],
  );

  function setField(field: string, value: string) {
    setCredentials((current) => ({ ...current, [field]: value }));
  }

  async function save() {
    setPending(true);
    setMessage(null);
    setError(null);
    const supplied = Object.fromEntries(
      Object.entries(credentials).filter(([, value]) => value.trim().length > 0),
    );
    const response = await fetch(base, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        organizationId,
        providerKey,
        capabilities,
        idxAuthorized,
        vowAuthorized,
        credentials: supplied,
      }),
    });
    const body = (await response.json()) as Envelope<Connection>;
    setPending(false);
    setCredentials({});
    if (!body.ok) {
      setError(body.message);
      return;
    }
    setMessage(
      body.data.providerImplemented
        ? "Configuration saved for this workspace. Credentials are stored as an opaque reference."
        : "Configuration saved. This provider is not implemented, so it cannot be tested or activated.",
    );
    await reload();
  }

  async function act(connectionId: string, action: "test" | "activate" | "suspend" | "disconnect") {
    setPending(true);
    setMessage(null);
    setError(null);
    const response = await fetch(`${base}/${encodeURIComponent(connectionId)}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action }),
    });
    const body = (await response.json()) as Envelope<{
      ok?: boolean;
      status?: string;
      listingDataAuthorized?: boolean;
    }>;
    setPending(false);
    if (!body.ok) {
      setError(body.message);
      await reload();
      return;
    }
    const authorized = action === "test" && body.data.listingDataAuthorized === true;
    setMessage(
      action === "test"
        ? authorized
          ? "Provider authentication succeeded. Listing authorization remains in place."
          : "Provider authentication succeeded. Listing data stays unauthorized until you activate."
        : `Connection ${action} completed.`,
    );
    await reload();
  }

  return (
    <PlatformPanel title="MLS & Data Connections">
      <p className="mb-4 text-xs text-slate-400">
        Credentials belong to this workspace. Houzzat platform tokens are not copied. A provider in the list is not a working integration unless it is marked implemented.
      </p>
      <div className="grid gap-3 md:grid-cols-2">
        <label className="block text-sm text-slate-200">
          Real estate board
          <select
            value={organizationId}
            onChange={(event) => setOrganizationId(event.target.value)}
            className="mt-1 w-full rounded-md border border-slate-700 bg-slate-950 px-2 py-1.5"
          >
            {(catalog?.organizations ?? []).map((organization) => (
              <option key={organization.id} value={organization.id}>
                {organization.name} ({organization.supportStatus})
              </option>
            ))}
          </select>
        </label>
        <label className="block text-sm text-slate-200">
          MLS provider
          <select
            value={providerKey}
            onChange={(event) => setProviderKey(event.target.value)}
            className="mt-1 w-full rounded-md border border-slate-700 bg-slate-950 px-2 py-1.5"
          >
            {(catalog?.providers ?? []).map((item) => (
              <option key={item.key} value={item.key}>
                {item.label}
                {item.implemented ? " — implemented" : " — not implemented"}
              </option>
            ))}
          </select>
        </label>
      </div>
      {provider ? <p className="mt-2 text-xs text-slate-400">{provider.summary}</p> : null}
      <div className="mt-4 grid gap-3 md:grid-cols-2">
        {(provider?.credentialFields ?? []).map((field) => (
          <label key={field} className="block text-sm text-slate-200">
            {FIELD_LABELS[field]}
            <input
              type={SECRET_FIELDS.has(field) ? "password" : "text"}
              autoComplete="off"
              value={credentials[field] ?? ""}
              onChange={(event) => setField(field, event.target.value)}
              placeholder="Leave blank to keep the saved value"
              className="mt-1 w-full rounded-md border border-slate-700 bg-slate-950 px-2 py-1.5"
            />
          </label>
        ))}
      </div>
      <fieldset className="mt-4 space-y-2">
        <legend className="text-xs uppercase tracking-wide text-slate-500">Granted capabilities</legend>
        {CAPABILITIES.map((capability) => (
          <label key={capability} className="mr-4 inline-flex items-center gap-2 text-sm text-slate-200">
            <input
              type="checkbox"
              checked={capabilities.includes(capability)}
              onChange={(event) => {
                setCapabilities((current) =>
                  event.target.checked
                    ? [...current, capability]
                    : current.filter((item) => item !== capability),
                );
              }}
            />
            {capability}
          </label>
        ))}
      </fieldset>
      {provider?.supportsIdxVow ? (
        <fieldset className="mt-4 space-y-2">
          <legend className="text-xs uppercase tracking-wide text-slate-500">Authorization</legend>
          <label className="mr-4 inline-flex items-center gap-2 text-sm text-slate-200">
            <input type="checkbox" checked={idxAuthorized} onChange={(event) => setIdxAuthorized(event.target.checked)} />
            IDX authorized
          </label>
          <label className="inline-flex items-center gap-2 text-sm text-slate-200">
            <input type="checkbox" checked={vowAuthorized} onChange={(event) => setVowAuthorized(event.target.checked)} />
            VOW authorized
          </label>
        </fieldset>
      ) : null}
      <button
        type="button"
        onClick={() => void save()}
        disabled={pending || !organizationId}
        className="mt-4 rounded-md bg-white px-3 py-1.5 text-sm font-medium text-slate-950 disabled:opacity-60"
      >
        {pending ? "Working…" : "Save configuration"}
      </button>
      <div className="mt-6 space-y-4">
        {(catalog?.connections ?? []).map((connection) => (
          <article key={connection.id} className="rounded-lg border border-slate-800 p-3 text-sm text-slate-200">
            <p className="font-medium">
              {connection.organizationName} · {connection.providerKey}
              {connection.providerImplemented ? "" : " · not implemented"}
            </p>
            <p className="mt-1 text-xs text-slate-400">
              Status {connection.status}. Membership {connection.membershipStatus ?? "none"}. Credentials {connection.credentialPresent ? "stored" : "missing"}.
            </p>
            <p className="mt-1 text-xs text-slate-400">
              Provider authentication {connection.providerAuthenticated ? connection.lastVerifiedAt ?? "succeeded" : "not authenticated"}. Listing authorization {connection.listingDataAuthorized ? "authorized" : "not authorized"}.
            </p>
            <p className="mt-1 text-xs text-slate-400">
              Last successful access {connection.lastSuccessfulAccessAt ?? "never"}.
            </p>
            <p className="mt-1 text-xs text-slate-400">
              Capabilities {connection.capabilities.join(", ") || "none"}. IDX {connection.idxAuthorized ? "yes" : "no"}. VOW {connection.vowAuthorized ? "yes" : "no"}.
            </p>
            {connection.lastErrorCode ? (
              <p className="mt-1 text-xs text-amber-200">Last error {connection.lastErrorCode}</p>
            ) : null}
            <div className="mt-3 flex flex-wrap gap-2">
              {(["test", "activate", "suspend", "disconnect"] as const).map((action) => (
                <button
                  key={action}
                  type="button"
                  disabled={pending}
                  onClick={() => void act(connection.id, action)}
                  className="rounded-md border border-slate-600 px-2 py-1 text-xs uppercase tracking-wide"
                >
                  {action}
                </button>
              ))}
            </div>
          </article>
        ))}
      </div>
      {message ? <p className="mt-3 text-sm text-emerald-300">{message}</p> : null}
      {error ? <p className="mt-3 text-sm text-amber-200">{error}</p> : null}
    </PlatformPanel>
  );
}
