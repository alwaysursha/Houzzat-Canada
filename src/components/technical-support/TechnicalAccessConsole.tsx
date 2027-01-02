"use client";

import { useEffect, useState } from "react";
import { TechnicalMfaQr } from "@/components/technical-support/TechnicalMfaQr";

type WorkspaceRow = {
  id: string;
  name: string;
  hostname: string;
  status: string;
  logoUrl: string | null;
  testConsumerConfigured: boolean;
};

export function TechnicalAccessConsole({
  email,
  mfaEnabled,
  mfaVerified,
  globalDisabled,
}: {
  email: string;
  mfaEnabled: boolean;
  mfaVerified: boolean;
  globalDisabled: boolean;
}) {
  const [secret, setSecret] = useState<string | null>(null);
  const [otpauth, setOtpauth] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [code, setCode] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [reason, setReason] = useState("");
  const [workspaces, setWorkspaces] = useState<WorkspaceRow[]>([]);
  const [ready, setReady] = useState(mfaVerified);
  const [enrolled, setEnrolled] = useState(mfaEnabled);

  useEffect(() => {
    if (!ready) return;
    void fetch("/api/technical/workspaces", { cache: "no-store" })
      .then(async (res) => {
        const body = (await res.json()) as { workspaces?: WorkspaceRow[] };
        setWorkspaces(body.workspaces ?? []);
      })
      .catch(() => setError("Unable to load authorized workspaces."));
  }, [ready]);

  async function enroll() {
    setError(null);
    const res = await fetch("/api/technical/mfa", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "enroll" }),
    });
    const body = (await res.json()) as {
      secret?: string;
      otpauth?: string;
      error?: string;
    };
    if (!res.ok || !body.secret || !body.otpauth) {
      setError(body.error ?? "Unable to start MFA enrollment.");
      return;
    }
    setSecret(body.secret);
    setOtpauth(body.otpauth);
  }

  async function copySecret() {
    if (!secret) return;
    try {
      await navigator.clipboard.writeText(secret);
      setCopied(true);
    } catch {
      setError("Unable to copy the setup key.");
    }
  }

  async function verify() {
    setError(null);
    const res = await fetch("/api/technical/mfa", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ code }),
    });
    const body = (await res.json()) as { error?: string };
    if (!res.ok) {
      setError(body.error ?? "Invalid authentication code.");
      return;
    }
    setSecret(null);
    setOtpauth(null);
    setCopied(false);
    setCode("");
    setEnrolled(true);
    setReady(true);
  }

  async function openWorkspace(workspaceId: string, next: string) {
    setError(null);
    const res = await fetch("/api/technical/session", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ workspaceId, reason, next }),
    });
    const body = (await res.json()) as { handoffUrl?: string; error?: string };
    if (!res.ok || !body.handoffUrl) {
      setError(body.error ?? "Unable to open workspace.");
      return;
    }
    window.location.href = body.handoffUrl;
  }

  return (
    <div className="min-h-dvh bg-mist px-4 py-8 text-ink">
      <div className="mx-auto max-w-4xl">
        <p className="text-xs font-semibold uppercase tracking-[0.16em] text-ink/50">
          HouzzatPRO Technical Access
        </p>
        <h1 className="mt-2 font-display text-3xl">Authorized workspaces</h1>
        <p className="mt-2 text-sm text-ink/70">{email}</p>

        {globalDisabled ? (
          <p className="mt-6 rounded-xl border border-line bg-surface p-4 text-sm">
            Technical access is currently disabled by Master Admin.
          </p>
        ) : null}

        {!ready ? (
          <div className="mt-6 rounded-2xl border border-line bg-surface p-5">
            <h2 className="text-lg font-semibold">Multi-factor authentication</h2>
            <p className="mt-2 text-sm text-ink/70">
              Technical access requires an authenticator code for this account.
            </p>
            {!enrolled && !secret ? (
              <div className="mt-4 space-y-3 text-sm text-ink/80">
                <ol className="list-decimal space-y-1 pl-5">
                  <li>Install Google Authenticator or Microsoft Authenticator.</li>
                  <li>Start setup, then scan the QR code or enter the setup key.</li>
                  <li>Enter the 6-digit code from the authenticator app.</li>
                </ol>
                <button
                  type="button"
                  onClick={() => void enroll()}
                  className="rounded-lg bg-ink px-4 py-2 text-sm text-white"
                >
                  Set up authenticator
                </button>
              </div>
            ) : null}
            {secret && otpauth ? (
              <div className="mt-4 space-y-4">
                <ol className="list-decimal space-y-1 pl-5 text-sm text-ink/80">
                  <li>Open Google Authenticator or Microsoft Authenticator.</li>
                  <li>Scan this QR code, or choose manual entry and paste the setup key.</li>
                  <li>Enter the 6-digit code below to finish enrollment.</li>
                </ol>
                <TechnicalMfaQr value={otpauth} />
                <div>
                  <p className="text-sm font-medium">Manual setup key</p>
                  <p className="mt-1 break-all rounded-lg bg-mist p-3 font-mono text-xs">
                    {secret}
                  </p>
                  <button
                    type="button"
                    onClick={() => void copySecret()}
                    className="mt-2 rounded-lg border border-line px-3 py-2 text-sm"
                  >
                    {copied ? "Copied" : "Copy setup key"}
                  </button>
                </div>
              </div>
            ) : null}
            <label className="mt-4 block text-sm">
              Authentication code
              <input
                value={code}
                onChange={(event) => setCode(event.target.value)}
                className="mt-1 w-full rounded-lg border border-line px-3 py-2"
                inputMode="numeric"
                autoComplete="one-time-code"
              />
            </label>
            <button
              type="button"
              onClick={() => void verify()}
              className="mt-4 rounded-lg bg-ink px-4 py-2 text-sm text-white"
            >
              Verify
            </button>
          </div>
        ) : (
          <div className="mt-6 space-y-4">
            <label className="block text-sm">
              Access reason
              <input
                value={reason}
                onChange={(event) => setReason(event.target.value)}
                className="mt-1 w-full rounded-lg border border-line bg-surface px-3 py-2"
                placeholder="Describe why this workspace is being inspected"
              />
            </label>
            {workspaces.map((workspace) => (
              <div
                key={workspace.id}
                className="flex flex-col gap-3 rounded-2xl border border-line bg-surface p-4 sm:flex-row sm:items-center sm:justify-between"
              >
                <div className="flex items-center gap-3">
                  {workspace.logoUrl ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={workspace.logoUrl}
                      alt=""
                      className="size-10 rounded-lg object-contain"
                    />
                  ) : (
                    <div className="size-10 rounded-lg bg-mist" />
                  )}
                  <div>
                    <p className="font-semibold">{workspace.name}</p>
                    <p className="text-xs text-ink/60">
                      {workspace.hostname} · {workspace.status}
                    </p>
                  </div>
                </div>
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() => void openWorkspace(workspace.id, "/")}
                    className="rounded-lg border border-line px-3 py-2 text-sm"
                  >
                    Open Website
                  </button>
                  <button
                    type="button"
                    onClick={() => void openWorkspace(workspace.id, "/agent")}
                    className="rounded-lg bg-ink px-3 py-2 text-sm text-white"
                  >
                    Open CRM
                  </button>
                  {workspace.testConsumerConfigured ? (
                    <button
                      type="button"
                      onClick={() =>
                        void openWorkspace(workspace.id, "/technical/customer")
                      }
                      className="rounded-lg border border-line px-3 py-2 text-sm"
                    >
                      Customer dashboard
                    </button>
                  ) : null}
                </div>
              </div>
            ))}
          </div>
        )}
        {error ? <p className="mt-4 text-sm text-red-700">{error}</p> : null}
      </div>
    </div>
  );
}
