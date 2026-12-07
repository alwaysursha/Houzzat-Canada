"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { getSession, signIn } from "next-auth/react";
import { useRouter } from "next/navigation";
import { ForgotPasswordRequest } from "@/components/auth/ForgotPasswordRequest";
import { PasswordField } from "@/components/auth/PasswordField";
import { useSiteAlert } from "@/components/feedback/SiteAlertProvider";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { authSuccessReturnPath } from "@/lib/auth/safe-callback-url";
import {
  loadRememberedLogin,
  rememberLoginCredentials,
} from "@/lib/auth/remembered-login";
import { flyToAccountPortal } from "@/lib/fly-to-account";
import { clearIntentionalSignOut } from "@/lib/mobile/biometrics";
import { offerBiometricsAfterCredentialsSignIn } from "@/lib/mobile/offer-biometrics-opt-in";

type SignInMode = "contact" | "password" | "check-email";

export function SignInForm({
  callbackUrl = null,
  onSuccess,
  onSwitchMode,
  initialEmail = null,
  notice = null,
  afterConsent = null,
}: {
  callbackUrl?: string | null;
  onSuccess?: () => void;
  onSwitchMode?: () => void;
  initialEmail?: string | null;
  notice?: string | null;
  afterConsent?: ReactNode;
}) {
  const router = useRouter();
  const { confirm } = useSiteAlert();
  const submitRef = useRef<HTMLButtonElement>(null);
  const [mode, setMode] = useState<SignInMode>("contact");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const [forgotPassword, setForgotPassword] = useState(false);

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      if (initialEmail) {
        setEmail(initialEmail);
        return;
      }
      const remembered = await loadRememberedLogin();
      if (cancelled || !remembered) return;
      setEmail(remembered.email);
      if (remembered.password) setPassword(remembered.password);
    })();
    return () => {
      cancelled = true;
    };
  }, [initialEmail]);

  function goAfterSession() {
    onSuccess?.();
    const dest = authSuccessReturnPath(callbackUrl);
    if (dest && dest !== window.location.pathname) {
      router.push(dest);
      router.refresh();
      return;
    }
    router.refresh();
    const fromRect = submitRef.current?.getBoundingClientRect() ?? null;
    window.setTimeout(() => flyToAccountPortal(fromRect), 40);
  }

  async function onContact(event: React.FormEvent) {
    event.preventDefault();
    setPending(true);
    setError(null);
    const response = await fetch("/api/auth/email-access/request", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        email: email.trim().toLowerCase(),
        phone,
        callbackUrl: callbackUrl ?? undefined,
      }),
    });
    setPending(false);
    if (!response.ok) {
      setError("Sign-in is temporarily unavailable. Please try again shortly.");
      return;
    }
    setMode("check-email");
  }

  async function onPassword(event: React.FormEvent) {
    event.preventDefault();
    setPending(true);
    setError(null);
    const normalizedEmail = email.trim().toLowerCase();
    const result = await signIn("credentials", {
      email: normalizedEmail,
      password,
      redirect: false,
    });
    if (result?.error) {
      setPending(false);
      if (result.error === "Configuration") {
        setError("Sign-in is temporarily unavailable. Please try again shortly.");
      } else {
        setError("Invalid email or password.");
      }
      return;
    }
    await rememberLoginCredentials({ email: normalizedEmail, password });
    const session = await getSession();
    const staffUserId = session?.user?.id;
    const staffRole = session?.user?.role;
    if (staffUserId && (staffRole === "AGENT" || staffRole === "ADMIN")) {
      void fetch("/api/agent/desk", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ deskAgentId: staffUserId }),
      }).catch(() => {});
    }
    await clearIntentionalSignOut({ userId: session?.user?.id });
    await offerBiometricsAfterCredentialsSignIn({
      email: normalizedEmail,
      password,
      confirm,
      userId: session?.user?.id,
    });
    setPending(false);
    goAfterSession();
  }

  if (forgotPassword) {
    return (
      <ForgotPasswordRequest
        initialEmail={email}
        onBack={() => setForgotPassword(false)}
      />
    );
  }

  if (mode === "check-email") {
    return (
      <div className="space-y-4">
        <p className="text-sm text-ink/80">
          If this email and mobile number match an account on this website, we
          sent a secure link. Open it and choose Continue. You will not be
          asked for a password.
        </p>
        <button
          type="button"
          onClick={() => setMode("password")}
          className="text-sm font-semibold text-canopy hover:underline"
        >
          Use password instead
        </button>
        {afterConsent}
      </div>
    );
  }

  if (mode === "password") {
    return (
      <form onSubmit={onPassword} className="space-y-4" autoComplete="on">
        <div className="space-y-2">
          <label className="text-sm font-medium" htmlFor="auth-signin-email">
            Email
          </label>
          <Input
            id="auth-signin-email"
            name="username"
            type="email"
            autoComplete="username"
            required
            value={email}
            onChange={(event) => setEmail(event.target.value)}
          />
        </div>
        <PasswordField
          id="auth-signin-password"
          name="password"
          label="Password"
          autoComplete="current-password"
          required
          value={password}
          onChange={setPassword}
          accessory={
            <button
              type="button"
              onClick={() => setForgotPassword(true)}
              className="text-sm font-semibold text-canopy hover:underline"
            >
              Forgot your password?
            </button>
          }
        />
        {notice ? <p className="text-sm text-ink/70">{notice}</p> : null}
        {error ? <p className="text-sm text-danger">{error}</p> : null}
        <Button type="submit" className="w-full" disabled={pending} ref={submitRef}>
          {pending ? "Signing in…" : "Sign in"}
        </Button>
        <button
          type="button"
          onClick={() => {
            setMode("contact");
            setError(null);
          }}
          className="text-sm font-semibold text-canopy hover:underline"
        >
          Use email and mobile number
        </button>
        {afterConsent}
      </form>
    );
  }

  return (
    <form onSubmit={onContact} className="space-y-4" autoComplete="on">
      <div className="space-y-2">
        <label className="text-sm font-medium" htmlFor="auth-signin-email">
          Email Address
        </label>
        <Input
          id="auth-signin-email"
          name="username"
          type="email"
          autoComplete="username"
          required
          value={email}
          onChange={(event) => setEmail(event.target.value)}
        />
      </div>
      <div className="space-y-2">
        <label className="text-sm font-medium" htmlFor="auth-signin-phone">
          Mobile Number
        </label>
        <Input
          id="auth-signin-phone"
          name="tel"
          type="tel"
          autoComplete="tel"
          required
          value={phone}
          onChange={(event) => setPhone(event.target.value)}
        />
      </div>
      {notice ? <p className="text-sm text-ink/70">{notice}</p> : null}
      {error ? <p className="text-sm text-danger">{error}</p> : null}
      <Button type="submit" className="w-full" disabled={pending} ref={submitRef}>
        {pending ? "Continuing…" : "Continue"}
      </Button>
      <button
        type="button"
        onClick={() => setMode("password")}
        className="text-sm font-semibold text-canopy hover:underline"
      >
        Use password instead
      </button>
      {onSwitchMode ? (
        <p className="text-center text-sm text-ink/60">
          Need access?{" "}
          <button
            type="button"
            onClick={onSwitchMode}
            className="font-semibold text-canopy hover:underline"
          >
            Continue
          </button>
        </p>
      ) : null}
      {afterConsent}
    </form>
  );
}
