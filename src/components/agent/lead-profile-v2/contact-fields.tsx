"use client";

import { useEffect, useState, type ReactNode } from "react";
import { BellRing, Check, MapPin, Phone, X, type LucideIcon } from "lucide-react";
import { verificationTagPalette } from "@/lib/crm/contact-verification";
import {
  formatPhoneAsYouType,
  formatPhoneDisplay,
} from "@/lib/phone/format";
import { cn } from "@/lib/utils";

export function ContactDisplayRow({
  icon: Icon,
  value,
  href,
  canEdit,
  onEdit,
  editLabel,
  updateRequested,
  canRequestUpdate,
  onRequestUpdate,
  requestLabel,
  requestPending,
  multiline = false,
  validityVerified: _validityVerified,
  otpVerified: _otpVerified,
  verificationTag,
  leadId,
  verifyChannel,
  onVerified,
  onTelClick: _onTelClick,
  emptyLabel = "N/A",
}: {
  icon: LucideIcon;
  value: string | null | undefined;
  href?: string;
  canEdit: boolean;
  onEdit: () => void;
  editLabel: string;
  updateRequested?: boolean;
  canRequestUpdate?: boolean;
  onRequestUpdate?: () => void;
  requestLabel?: string;
  requestPending?: boolean;
  multiline?: boolean;
  /** Kept so existing callers compile. The tag replaces this icon. */
  validityVerified?: boolean;
  verificationTag?: string;
  otpVerified?: boolean;
  leadId?: string;
  verifyChannel?: "phone" | "email";
  onVerified?: () => void;
  /** CRM customer Call only — starts the shared Call Outcome session. */
  onTelClick?: (event: { currentTarget: HTMLElement }) => void;
  emptyLabel?: string;
}) {
  const shown =
    Icon === Phone || href?.startsWith("tel:")
      ? formatPhoneDisplay(value) || value
      : value;
  const valueClass = multiline
    ? "min-w-0 break-words leading-snug"
    : "min-w-0 truncate";
  const [darkTags, setDarkTags] = useState(false);
  useEffect(() => {
    const media = window.matchMedia("(prefers-color-scheme: dark)");
    const apply = () => setDarkTags(media.matches);
    apply();
    media.addEventListener("change", apply);
    return () => media.removeEventListener("change", apply);
  }, []);
  const [manageOpen, setManageOpen] = useState(false);
  const [reason, setReason] = useState("");
  const [manageError, setManageError] = useState<string | null>(null);
  async function applyAction(action: "verified" | "unverified" | "invalid") {
    if (!leadId || !verifyChannel) return;
    setManageError(null);
    const res = await fetch("/api/agent/leads/verify-contact", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        leadId,
        channel: verifyChannel,
        action,
        reason: reason || undefined,
      }),
    });
    if (!res.ok) {
      setManageError("Could not update verification");
      return;
    }
    setManageOpen(false);
    onVerified?.();
  }
  const palette = verificationTagPalette(darkTags);
  const tagColors =
    verificationTag && verificationTag in palette
      ? palette[verificationTag as keyof typeof palette]
      : null;
  const verificationChip =
    tagColors && value?.trim() ? (
      <button
        type="button"
        className="inline-flex shrink-0 items-center rounded-full px-1.5 py-0.5 text-[10px] font-semibold"
        style={{
          color: tagColors.foreground,
          backgroundColor: tagColors.background,
        }}
        onClick={() => setManageOpen(true)}
      >
        {verificationTag}
      </button>
    ) : null;

  return (
    <div className="w-full min-w-0">
      <div className="flex w-full min-w-0 items-center gap-1.5">
        <button
          type="button"
          disabled={!canEdit}
          onClick={onEdit}
          aria-label={editLabel}
          className={cn(
            "flex min-w-0 flex-1 text-left text-[13px] hover:underline disabled:no-underline",
            value ? "text-[#2b6cb0]" : "text-[#94a3b8]",
            multiline ? "items-start gap-1.5" : "items-center gap-1.5",
          )}
        >
          <Icon className="size-3.5 shrink-0" />
          <span className={valueClass}>{shown || emptyLabel}</span>
        </button>
        {verificationChip}
        {updateRequested ? (
          <span className="inline-flex min-w-0 flex-1 items-center rounded-full bg-amber-50 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-[0.08em] text-amber-900">
            Requested
          </span>
        ) : null}
        {canRequestUpdate && onRequestUpdate ? (
          <button
            type="button"
            onClick={onRequestUpdate}
            disabled={requestPending}
            aria-label={requestLabel ?? "Email and notify client to update"}
            title={
              updateRequested
                ? "Client has already been asked — email and push were sent"
                : (requestLabel ?? "Email and notify the client")
            }
            className={cn(
              "inline-flex size-7 shrink-0 items-center justify-center rounded-md transition disabled:opacity-50",
              updateRequested
                ? "bg-amber-100 text-amber-800"
                : "text-[#64748b] hover:bg-[#f1f5f9] hover:text-[#1e2a38]",
            )}
          >
            <BellRing className="size-3.5" />
            {updateRequested ? (
              <span className="sr-only">Update requested</span>
            ) : null}
          </button>
        ) : null}
      </div>
      {manageOpen ? (
        <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/30 p-4 sm:items-center">
          <div className="w-full max-w-sm rounded-xl bg-white p-4 shadow-xl">
            <h3 className="text-sm font-semibold text-[#1e2a38]">
              Update verification
            </h3>
            <p className="mt-1 text-xs text-[#64748b]">
              Verified means agent confirmed. It does not claim OTP or a system email check.
            </p>
            <div className="mt-3 flex flex-col gap-2">
              {(["verified", "unverified", "invalid"] as const).map((action) => (
                <button
                  key={action}
                  type="button"
                  className="rounded-lg border border-[#e2e8f0] px-3 py-2 text-left text-sm font-semibold"
                  onClick={() => void applyAction(action)}
                >
                  {action === "verified"
                    ? "Verified"
                    : action === "unverified"
                      ? "Unverified"
                      : "Invalid"}
                </button>
              ))}
            </div>
            <input
              value={reason}
              onChange={(event) => setReason(event.target.value)}
              placeholder="Optional reason"
              className="mt-3 w-full rounded-md border border-[#e2e8f0] px-2 py-1.5 text-sm"
            />
            {manageError ? (
              <p className="mt-2 text-xs text-[#BC3541]">{manageError}</p>
            ) : null}
            <button
              type="button"
              className="mt-3 text-sm text-[#64748b]"
              onClick={() => setManageOpen(false)}
            >
              Cancel
            </button>
          </div>
        </div>
      ) : null}
    </div>
  );
}

export function ContactEditRow({
  type,
  value,
  pending,
  onChange,
  onSave,
  onCancel,
}: {
  type: "tel" | "email" | "text";
  value: string;
  pending: boolean;
  onChange: (value: string) => void;
  onSave: () => void;
  onCancel: () => void;
}) {
  const placeholder =
    type === "tel"
      ? "(647) 221 - 4949"
      : type === "email"
        ? "Email address"
        : "Home address";

  return (
    <div className="flex items-center gap-1">
      <input
        type={type}
        value={type === "tel" ? formatPhoneAsYouType(value) : value}
        autoFocus
        disabled={pending}
        onChange={(e) =>
          onChange(
            type === "tel"
              ? formatPhoneAsYouType(e.target.value)
              : e.target.value,
          )
        }
        onKeyDown={(e) => {
          if (e.key === "Enter") {
            e.preventDefault();
            onSave();
          }
          if (e.key === "Escape") {
            e.preventDefault();
            onCancel();
          }
        }}
        className="min-w-0 flex-1 rounded-md border border-[#cbd5e1] px-2 py-1 text-[13px] text-[#1e2a38] outline-none focus:border-[#0d9488]"
        placeholder={placeholder}
      />
      <button
        type="button"
        disabled={pending || (type === "email" && !value.trim())}
        onClick={onSave}
        aria-label="Save"
        className="inline-flex size-7 shrink-0 items-center justify-center rounded-md bg-[#0d9488] text-white disabled:opacity-50"
      >
        <Check className="size-3.5" />
      </button>
      <button
        type="button"
        disabled={pending}
        onClick={onCancel}
        aria-label="Cancel"
        className="inline-flex size-7 shrink-0 items-center justify-center rounded-md text-[#64748b] hover:bg-[#f1f5f9]"
      >
        <X className="size-3.5" />
      </button>
    </div>
  );
}

export function InfoRow({ label, value }: { label: string; value: ReactNode }) {
  return (
    <div className="grid grid-cols-[120px_1fr] gap-2 border-b border-[#eef2f6] py-2 text-[13px] last:border-0 xl:grid-cols-[132px_1fr]">
      <dt className="font-medium text-[#94a3b8]">{label}</dt>
      <dd className="min-w-0 break-words font-medium text-[#1e2a38]">
        {value || "—"}
      </dd>
    </div>
  );
}

export function DetailColumn({
  title,
  children,
}: {
  title: string;
  children: ReactNode;
}) {
  return (
    <div className="min-w-0">
      <h4 className="mb-1 text-[12px] font-bold uppercase tracking-[0.06em] text-[#64748b]">
        {title}
      </h4>
      <dl>{children}</dl>
    </div>
  );
}

export { MapPin, Phone };
