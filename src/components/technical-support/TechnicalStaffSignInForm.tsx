"use client";

import { useState } from "react";
import { signIn } from "next-auth/react";
import { PasswordField } from "@/components/auth/PasswordField";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  TECHNICAL_STAFF_PORTAL_PATH,
  TECHNICAL_STAFF_PROVIDER_ID,
} from "@/lib/technical-support/credentials-constants";
import { hardGo } from "@/lib/mobile/nav-back";

const INPUT_CLASS =
  "h-12 border-white/70 bg-white/95 text-ink shadow-sm backdrop-blur-sm placeholder:text-ink/40 focus-visible:border-[#0B5C49]/35 focus-visible:ring-[#0B5C49]/25";

export function TechnicalStaffSignInForm() {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  async function onSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setPending(true);
    setError(null);
    const result = await signIn(TECHNICAL_STAFF_PROVIDER_ID, {
      email: email.trim().toLowerCase(),
      password,
      redirect: false,
      callbackUrl: TECHNICAL_STAFF_PORTAL_PATH,
    });
    if (!result?.ok) {
      setPending(false);
      setError("Invalid email or password.");
      return;
    }
    hardGo(TECHNICAL_STAFF_PORTAL_PATH);
  }

  return (
    <form className="space-y-4" onSubmit={(event) => void onSubmit(event)}>
      <Input
        value={email}
        onChange={(event) => setEmail(event.target.value)}
        placeholder="Email"
        type="email"
        autoComplete="username"
        className={INPUT_CLASS}
        required
      />
      <PasswordField
        id="technical-staff-password"
        label="Password"
        value={password}
        onChange={setPassword}
        placeholder="Password"
        autoComplete="current-password"
        inputClassName={INPUT_CLASS}
        labelClassName="text-[#0B5C49]"
        required
      />
      {error ? <p className="text-sm text-rose-700">{error}</p> : null}
      <Button type="submit" className="w-full" disabled={pending}>
        {pending ? "Signing in…" : "Sign in to technical support"}
      </Button>
    </form>
  );
}
