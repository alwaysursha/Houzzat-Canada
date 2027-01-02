"use client";

import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { EMAIL_ACCESS_OTP_OFFER_COOKIE } from "@/lib/auth/email-access-constants";
import { useTechnicalStaffSession } from "@/hooks/use-technical-staff-session";

function readOfferCookie(): boolean {
  if (typeof document === "undefined") return false;
  return document.cookie
    .split(";")
    .some((part) => part.trim().startsWith(`${EMAIL_ACCESS_OTP_OFFER_COOKIE}=`));
}

function clearOfferCookie() {
  document.cookie = `${EMAIL_ACCESS_OTP_OFFER_COOKIE}=; Max-Age=0; Path=/; SameSite=Lax`;
}

/**
 * Optional mobile check after a session already exists.
 * Skip leaves the number unverified and does not send a message.
 */
export function OptionalPhoneOtpOffer() {
  const isTechnicalStaff = useTechnicalStaffSession();
  const [open, setOpen] = useState(false);
  const [code, setCode] = useState("");
  const [pending, setPending] = useState(false);
  const [sent, setSent] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (isTechnicalStaff || !readOfferCookie()) return;
    let cancelled = false;
    void (async () => {
      const response = await fetch("/api/auth/phone-otp/status").catch(
        () => null,
      );
      const body = (await response?.json().catch(() => null)) as {
        offer?: boolean;
      } | null;
      if (cancelled) return;
      if (!response?.ok || !body?.offer) {
        clearOfferCookie();
        return;
      }
      setOpen(true);
    })();
    return () => {
      cancelled = true;
    };
  }, [isTechnicalStaff]);

  if (!open) return null;

  async function sendCode() {
    setPending(true);
    setError(null);
    const response = await fetch("/api/auth/phone-otp/send", { method: "POST" });
    const body = (await response.json().catch(() => null)) as {
      error?: string;
      alreadyVerified?: boolean;
    } | null;
    setPending(false);
    if (body?.alreadyVerified) {
      clearOfferCookie();
      setOpen(false);
      return;
    }
    if (!response.ok) {
      setError(body?.error ?? "The code could not be sent.");
      return;
    }
    setSent(true);
  }

  async function confirmCode() {
    setPending(true);
    setError(null);
    const response = await fetch("/api/auth/phone-otp/confirm", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ code }),
    });
    const body = (await response.json().catch(() => null)) as {
      error?: string;
    } | null;
    setPending(false);
    if (!response.ok) {
      setError(body?.error ?? "That code did not match.");
      return;
    }
    clearOfferCookie();
    setOpen(false);
  }

  function skip() {
    clearOfferCookie();
    setOpen(false);
  }

  return (
    <div className="fixed inset-x-0 bottom-0 z-[90] px-4 pb-4">
      <div className="mx-auto max-w-md rounded-2xl border border-line bg-surface p-4 shadow-2xl">
        <p className="text-sm font-semibold text-ink">Verify your mobile</p>
        <p className="mt-1 text-sm text-ink/70">
          This is optional. Skipping leaves the number unverified and does not
          sign you out.
        </p>
        {sent ? (
          <div className="mt-3 space-y-2">
            <label className="text-sm font-medium" htmlFor="optional-otp-code">
              Code
            </label>
            <Input
              id="optional-otp-code"
              inputMode="numeric"
              autoComplete="one-time-code"
              value={code}
              onChange={(event) => setCode(event.target.value)}
            />
          </div>
        ) : null}
        {error ? <p className="mt-2 text-sm text-danger">{error}</p> : null}
        <div className="mt-3 flex gap-2">
          {sent ? (
            <Button
              type="button"
              disabled={pending || code.trim().length < 4}
              onClick={() => {
                void confirmCode();
              }}
            >
              Confirm code
            </Button>
          ) : (
            <Button
              type="button"
              disabled={pending}
              onClick={() => {
                void sendCode();
              }}
            >
              Send code
            </Button>
          )}
          <Button type="button" variant="secondary" onClick={skip}>
            Skip OTP
          </Button>
        </div>
      </div>
    </div>
  );
}
