"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  type ReactNode,
} from "react";
import { X } from "lucide-react";
import { authModalCopy } from "@/components/auth/auth-modal-copy";
import { LeadCaptureFunnel } from "@/components/auth/lead-funnel/LeadCaptureFunnel";
import { TourThisHomePrompt } from "@/components/auth/lead-funnel/TourThisHomePrompt";
import { SignInForm } from "@/components/auth/SignInForm";
import { SignUpForm } from "@/components/auth/SignUpForm";
import { SignaturePortalBrandLockup } from "@/components/templates/signature-portal/SignaturePortalBrandLockup";
import { SignaturePortalBrokerageMark } from "@/components/templates/signature-portal/SignaturePortalBrokerageMark";
import { TenantHeaderBrand } from "@/components/tenancy/TenantHeaderBrand";
import { HIGH_OCTANE_STAGING_WORKSPACE_SLUG } from "@/lib/tenancy/templates/high-octane-staging-slug";
import {
  isPrestigeCollectionOneTemplateId,
  isSignaturePortalTemplateId,
} from "@/lib/tenancy/templates";
import { signaturePortalLogoDisplaySrc } from "@/lib/tenancy/templates/signature-portal-logo";
import { prestigeHasWebsiteWordmark } from "@/lib/tenancy/templates/prestige-workspace-content";
import prestigeAuthStyles from "@/components/auth/prestige-auth-modal.module.css";
import {
  getPresentedTenantBrand,
  getPresentedTenantBrandServerSnapshot,
  subscribePresentedTenantBrand,
} from "@/components/tenancy/presented-tenant-brand";
import { EXISTING_ACCOUNT_SIGN_IN_MESSAGE } from "@/lib/auth/existing-account-message";
import type { CaptureIntentType } from "@/lib/auth/capture-intent";
import { hadClientSession } from "@/lib/auth/remembered-login";
import { acquireScrollLock } from "@/lib/scroll-lock";
import { visualViewportOverlayStyle } from "@/lib/visual-viewport-overlay-style";
import { cn } from "@/lib/utils";

export type AuthMode = "sign-in" | "sign-up";

export type AuthSignupPrefill = {
  name: string;
  email: string;
};

type OpenAuthOptions = {
  mode?: AuthMode;
  callbackUrl?: string | null;
  /** Presentation only. Never sent to signup or credentials APIs. */
  intent?: CaptureIntentType | null;
  /** Signup form convenience only. Never stored and never sent as identity. */
  signupPrefill?: AuthSignupPrefill | null;
  /** Known sign-in notice. Presentation only. */
  notice?: string | null;
};

type AuthModalContextValue = {
  open: boolean;
  mode: AuthMode;
  callbackUrl: string | null;
  intent: CaptureIntentType | null;
  signupPrefill: AuthSignupPrefill | null;
  accessNotice: string | null;
  openAuth: (options?: OpenAuthOptions) => void;
  closeAuth: () => void;
  setMode: (mode: AuthMode) => void;
};

const AuthModalContext = createContext<AuthModalContextValue | null>(null);

export function useAuthModal() {
  const ctx = useContext(AuthModalContext);
  if (!ctx) {
    throw new Error("useAuthModal must be used within AuthModalProvider");
  }
  return ctx;
}

function AuthModalTabs({
  mode,
  signInLabel,
  onMode,
  tone = "default",
}: {
  mode: AuthMode;
  signInLabel: string;
  onMode: (mode: AuthMode) => void;
  tone?: "default" | "prestige";
}) {
  const options = [
    ["sign-in", signInLabel],
    ["sign-up", "Sign up"],
  ] as const;

  if (tone === "prestige") {
    return (
      <div className={prestigeAuthStyles.tabs} role="tablist" aria-label="Account">
        {options.map(([value, label]) => (
          <button
            key={value}
            type="button"
            role="tab"
            aria-selected={mode === value}
            onClick={() => onMode(value)}
            className={mode === value ? prestigeAuthStyles.tabOn : prestigeAuthStyles.tab}
          >
            {label}
          </button>
        ))}
      </div>
    );
  }

  return (
    <div
      className="grid min-w-0 flex-1 grid-cols-2 rounded-xl bg-mist p-1"
      role="tablist"
      aria-label="Account"
    >
      {options.map(([value, label]) => (
        <button
          key={value}
          type="button"
          role="tab"
          aria-selected={mode === value}
          onClick={() => onMode(value)}
          className={cn(
            "rounded-lg px-3 py-2.5 text-sm transition",
            mode === value
              ? "bg-surface font-semibold text-canopy shadow-sm ring-1 ring-canopy/20"
              : "font-medium text-ink/50 hover:text-ink/75",
          )}
        >
          {label}
        </button>
      ))}
    </div>
  );
}

type PanelPhase = "auth" | "funnel";

function AuthModalPanel({
  phase,
  onFunnelComplete,
}: {
  phase: PanelPhase;
  onFunnelComplete: (result: {
    showTour: boolean;
    mlsNumber: string | null;
  }) => void;
}) {
  const {
    open,
    mode,
    callbackUrl,
    intent,
    signupPrefill,
    accessNotice,
    closeAuth,
    setMode,
  } = useAuthModal();
  const overlayRef = useRef<HTMLDivElement>(null);
  const [loginAgain, setLoginAgain] = useState(false);
  const [prefillEmail, setPrefillEmail] = useState<string | null>(null);
  const [authNotice, setAuthNotice] = useState<string | null>(null);
  const [signupName, setSignupName] = useState("");
  const [signupEmail, setSignupEmail] = useState("");
  const [appliedPrefillKey, setAppliedPrefillKey] = useState<string | null>(
    null,
  );
  const prefillKey = signupPrefill
    ? `${signupPrefill.name}\0${signupPrefill.email}`
    : "";
  if (open) {
    if (prefillKey !== appliedPrefillKey) {
      setAppliedPrefillKey(prefillKey);
      setSignupName(signupPrefill?.name ?? "");
      setSignupEmail(signupPrefill?.email ?? "");
      if (signupPrefill?.email) setPrefillEmail(signupPrefill.email);
    }
  } else if (appliedPrefillKey !== null) {
    setAppliedPrefillKey(null);
    setSignupName("");
    setSignupEmail("");
  }
  const brand = useSyncExternalStore(
    subscribePresentedTenantBrand,
    getPresentedTenantBrand,
    getPresentedTenantBrandServerSnapshot,
  );

  useEffect(() => {
    if (!open) {
      setPrefillEmail(null);
      setAuthNotice(null);
      return;
    }
    setLoginAgain(hadClientSession());
  }, [open]);

  // Pin Free Access / auth chrome to the visual viewport so mobile keyboards
  // and browser toolbar resize cannot leave inputs or CTAs off-screen.
  useEffect(() => {
    if (!open) return;
    function syncViewport() {
      const el = overlayRef.current;
      if (!el) return;
      const style = visualViewportOverlayStyle(window.visualViewport);
      el.style.left = style.left;
      el.style.top = style.top;
      el.style.width = style.width;
      el.style.height = style.height;
      el.style.right = style.right;
      el.style.bottom = style.bottom;
    }
    syncViewport();
    window.addEventListener("resize", syncViewport);
    const vv = window.visualViewport;
    vv?.addEventListener("resize", syncViewport);
    vv?.addEventListener("scroll", syncViewport);
    return () => {
      window.removeEventListener("resize", syncViewport);
      vv?.removeEventListener("resize", syncViewport);
      vv?.removeEventListener("scroll", syncViewport);
      const el = overlayRef.current;
      if (!el) return;
      el.style.left = "";
      el.style.top = "";
      el.style.width = "";
      el.style.height = "";
      el.style.right = "";
      el.style.bottom = "";
    };
  }, [open]);

  if (!open) return null;

  const signInLabel = loginAgain ? "Login again" : "Sign in";
  const displayName = brand?.displayName?.trim() || "your team";
  const copy = intent ? authModalCopy(intent, mode, displayName) : null;
  const listingGate = intent === "VIEW_LISTING";
  const captureCompact = Boolean(intent);
  /** Capture-first listing gate: bottom Sign in only — no top tabs. */
  const hideTopAuthTabs = listingGate;
  const prestigeAuth = Boolean(brand && prestigeHasWebsiteWordmark(brand.workspaceSlug));
  const prestigeDialog =
    prestigeAuth ||
    Boolean(
      brand &&
        phase === "funnel" &&
        isPrestigeCollectionOneTemplateId(brand.templateId),
    );

  function selectMode(next: AuthMode) {
    if (next === "sign-up") setAuthNotice(null);
    if (next === "sign-in" && signupEmail.trim()) {
      setPrefillEmail(signupEmail.trim());
    }
    setMode(next);
  }

  return (
    <div
      ref={overlayRef}
      className={cn(
        "fixed inset-0 z-[100] flex items-center justify-center overflow-hidden overscroll-none px-3 sm:px-4 sm:py-8",
        listingGate || phase === "funnel"
          ? "py-3 pt-[max(0.75rem,env(safe-area-inset-top))] pb-[max(0.75rem,env(safe-area-inset-bottom))]"
          : "py-4",
      )}
    >
      {prestigeDialog ? (
        listingGate || phase === "funnel" ? (
          <div className={prestigeAuthStyles.backdrop} />
        ) : (
          <button
            type="button"
            className={prestigeAuthStyles.backdrop}
            aria-label="Close sign in"
            onClick={closeAuth}
          />
        )
      ) : listingGate || phase === "funnel" ? (
        <div className="absolute inset-0 bg-ink/[0.06]" />
      ) : (
        <button
          type="button"
          className="absolute inset-0 bg-ink/25 backdrop-blur-[1px]"
          aria-label="Close sign in"
          onClick={closeAuth}
        />
      )}
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="auth-modal-title"
        className={cn(
          "relative z-10 flex w-full flex-col",
          prestigeDialog
            ? prestigeAuthStyles.dialog
            : "rounded-2xl border border-line/80 bg-surface",
          phase === "funnel"
            ? "max-h-[min(88vh,calc(100dvh-1.25rem))] overflow-x-hidden overflow-y-auto shadow-[0_12px_40px_-18px_rgba(16,28,24,0.28)]"
            : listingGate
              ? "max-h-[min(72vh,calc(100dvh-2rem))] overflow-hidden shadow-[0_14px_40px_-16px_rgba(16,28,24,0.28)] sm:max-h-[min(85vh,calc(100dvh-1.5rem))]"
              : captureCompact
                ? "max-h-[min(85vh,calc(100dvh-1.5rem))] overflow-hidden shadow-[0_14px_40px_-16px_rgba(16,28,24,0.32)]"
                : "max-h-[min(78vh,38rem)] max-w-md overflow-hidden shadow-xl",
        )}
        style={
          captureCompact || phase === "funnel"
            ? {
                maxWidth: phase === "funnel" ? 400 : listingGate ? 380 : 440,
              }
            : undefined
        }
      >
        {phase === "funnel" ? (
          <>
            <h2 id="auth-modal-title" className="sr-only">
              Continue your registration
            </h2>
            <LeadCaptureFunnel onComplete={onFunnelComplete} />
          </>
        ) : copy ? (
          <>
            <div
              className={
                prestigeAuth
                  ? prestigeAuthStyles.mast
                  : cn(
                      "flex shrink-0 items-start gap-3 border-b border-line sm:px-5",
                      listingGate ? "px-4 py-2.5 sm:py-3.5" : "px-4 py-3.5",
                    )
              }
            >
              <div className={prestigeAuth ? prestigeAuthStyles.copy : "min-w-0 flex-1"}>
                {prestigeAuth && brand?.logoUrl ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={brand.logoUrl}
                    alt={brand.displayName}
                    className={prestigeAuthStyles.wordmark}
                  />
                ) : brand?.workspaceSlug === HIGH_OCTANE_STAGING_WORKSPACE_SLUG ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src="/media/royal-collection/high-octane/logo-ink.svg"
                    alt="HIGH OCTANE"
                    className="block h-8 w-auto max-w-full object-contain object-left sm:h-9"
                  />
                ) : isSignaturePortalTemplateId(brand?.templateId) ? (
                  <div className="flex flex-col items-start gap-2">
                    <SignaturePortalBrandLockup
                      name={brand?.displayName?.trim() || ""}
                      logoUrl={brand?.logoUrl ?? null}
                      displaySrc={signaturePortalLogoDisplaySrc(
                        brand?.logoUrl ?? null,
                        brand?.version ?? 0,
                      )}
                      variant="auth"
                    />
                    <SignaturePortalBrokerageMark
                      logoUrl={
                        brand?.professionalIdentity.brokerage.logoUrl ??
                        brand?.brokerageLogoUrl ??
                        null
                      }
                      name={
                        brand?.professionalIdentity.brokerage.name ??
                        brand?.agent?.brokerageName ??
                        null
                      }
                      surface="auth"
                    />
                  </div>
                ) : (
                  <TenantHeaderBrand
                    displayName={brand?.displayName?.trim() || ""}
                    logoUrl={brand?.logoUrl ?? null}
                    primaryColor={brand?.colors.primary}
                    showLogoMark={Boolean(brand && !brand.isHouzzatWorkspace)}
                  />
                )}
                <h2
                  id="auth-modal-title"
                  className={
                    mode === "sign-in"
                      ? "sr-only"
                      : prestigeAuth
                        ? prestigeAuthStyles.headline
                        : cn(
                            "mt-1.5 font-display leading-tight text-ink sm:mt-2 sm:text-xl",
                            listingGate ? "text-base sm:text-xl" : "text-lg",
                          )
                  }
                >
                  {mode === "sign-in" ? copy.subhead : copy.headline}
                </h2>
                <p
                  className={
                    prestigeAuth
                      ? prestigeAuthStyles.subhead
                      : cn(
                          "leading-snug text-ink/65 sm:leading-relaxed",
                          mode === "sign-in" ? "mt-2 text-sm" : "mt-0.5 sm:mt-1",
                          mode !== "sign-in" && (listingGate ? "text-[13px] sm:text-sm" : "text-sm"),
                        )
                  }
                  aria-hidden={mode === "sign-in" ? true : undefined}
                >
                  {copy.subhead}
                </p>
                {copy.freshness ? (
                  <p className={prestigeAuth ? prestigeAuthStyles.note : "mt-1 text-[11px] leading-snug text-ink/45 sm:text-xs"}>
                    {copy.freshness}
                  </p>
                ) : null}
              </div>
              {listingGate ? null : (
                <button
                  type="button"
                  onClick={closeAuth}
                  className={
                    prestigeAuth
                      ? prestigeAuthStyles.close
                      : "inline-flex size-9 shrink-0 items-center justify-center rounded-lg border border-line text-ink/70 transition hover:bg-mist"
                  }
                  aria-label="Close"
                >
                  <X className="size-4" />
                </button>
              )}
            </div>
            {hideTopAuthTabs ? null : (
              <div
                className={
                  prestigeAuth
                    ? prestigeAuthStyles.tabRow
                    : "flex shrink-0 items-center gap-3 border-b border-line px-4 py-2.5 sm:px-5"
                }
              >
                <AuthModalTabs
                  mode={mode}
                  signInLabel={signInLabel}
                  onMode={selectMode}
                  tone={prestigeAuth ? "prestige" : "default"}
                />
              </div>
            )}
            <div
              className={
                prestigeAuth
                  ? prestigeAuthStyles.body
                  : cn(
                      "min-h-0 flex-1 overflow-y-auto px-5",
                      listingGate ? "py-3 sm:py-4" : "py-4",
                    )
              }
            >
              {mode === "sign-in" ? (
                <SignInForm
                  callbackUrl={callbackUrl}
                  initialEmail={prefillEmail}
                  notice={authNotice ?? accessNotice}
                  onSuccess={closeAuth}
                  onSwitchMode={() => setMode("sign-up")}
                />
              ) : (
                <SignUpForm
                  callbackUrl={callbackUrl}
                  displayName={displayName}
                  initialName={signupName}
                  initialEmail={signupEmail}
                  intent={intent}
                  ctaLabel={copy.cta}
                  compact={listingGate}
                  onIdentityChange={(next) => {
                    setSignupName(next.name);
                    setSignupEmail(next.email);
                  }}
                  onSuccess={() => {
                    /* funnel phase handled by provider */
                  }}
                  onSwitchMode={() => {
                    if (signupEmail.trim()) setPrefillEmail(signupEmail.trim());
                    setMode("sign-in");
                  }}
                  onExistingAccount={(email) => {
                    setSignupEmail(email);
                    setPrefillEmail(email);
                    setAuthNotice(EXISTING_ACCOUNT_SIGN_IN_MESSAGE);
                    setMode("sign-in");
                  }}
                />
              )}
            </div>
          </>
        ) : (
          <>
            <h2 id="auth-modal-title" className="sr-only">
              {mode === "sign-in" ? signInLabel : "Sign up"}
            </h2>
            {prestigeAuth && brand?.logoUrl ? (
              <div className={prestigeAuthStyles.mast}>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={brand.logoUrl}
                  alt={brand.displayName}
                  className={prestigeAuthStyles.wordmark}
                />
                <button
                  type="button"
                  onClick={closeAuth}
                  className={prestigeAuthStyles.close}
                  aria-label="Close"
                >
                  <X className="size-4" />
                </button>
              </div>
            ) : null}
            <div
              className={
                prestigeAuth
                  ? prestigeAuthStyles.tabRow
                  : "flex shrink-0 items-center gap-3 border-b border-line px-4 py-3.5 sm:px-5"
              }
            >
              <AuthModalTabs
                mode={mode}
                signInLabel={signInLabel}
                onMode={selectMode}
                tone={prestigeAuth ? "prestige" : "default"}
              />
              {prestigeAuth ? null : (
                <button
                  type="button"
                  onClick={closeAuth}
                  className="inline-flex size-9 shrink-0 items-center justify-center rounded-lg border border-line text-ink/70 transition hover:bg-mist"
                  aria-label="Close"
                >
                  <X className="size-4" />
                </button>
              )}
            </div>
            <div className={prestigeAuth ? prestigeAuthStyles.body : "min-h-0 flex-1 overflow-y-auto px-5 py-5"}>
              {mode === "sign-in" ? (
                <SignInForm
                  callbackUrl={callbackUrl}
                  initialEmail={prefillEmail}
                  notice={authNotice ?? accessNotice}
                  onSuccess={closeAuth}
                  onSwitchMode={() => setMode("sign-up")}
                />
              ) : (
                <SignUpForm
                  callbackUrl={callbackUrl}
                  displayName={displayName}
                  initialName={signupName}
                  initialEmail={signupEmail}
                  intent={intent}
                  ctaLabel="Continue"
                  onIdentityChange={(next) => {
                    setSignupName(next.name);
                    setSignupEmail(next.email);
                  }}
                  onSuccess={() => {
                    /* funnel handled by provider */
                  }}
                  onSwitchMode={() => {
                    if (signupEmail.trim()) setPrefillEmail(signupEmail.trim());
                    setMode("sign-in");
                  }}
                  onExistingAccount={(email) => {
                    setSignupEmail(email);
                    setPrefillEmail(email);
                    setAuthNotice(EXISTING_ACCOUNT_SIGN_IN_MESSAGE);
                    setMode("sign-in");
                  }}
                />
              )}
            </div>
          </>
        )}
      </div>
    </div>
  );
}

export function AuthModalProvider({ children }: { children: ReactNode }) {
  const [open, setOpen] = useState(false);
  const [mode, setMode] = useState<AuthMode>("sign-in");
  const [callbackUrl, setCallbackUrl] = useState<string | null>(null);
  const [intent, setIntent] = useState<CaptureIntentType | null>(null);
  const [signupPrefill, setSignupPrefill] = useState<AuthSignupPrefill | null>(
    null,
  );
  const [accessNotice, setAccessNotice] = useState<string | null>(null);
  const [phase, setPhase] = useState<PanelPhase>("auth");
  const [tourPrompt, setTourPrompt] = useState<{
    mlsNumber: string;
  } | null>(null);

  const openAuth = useCallback((options?: OpenAuthOptions) => {
    setMode(options?.mode ?? "sign-in");
    setCallbackUrl(options?.callbackUrl ?? null);
    setIntent(options?.intent ?? null);
    setSignupPrefill(options?.signupPrefill ?? null);
    setAccessNotice(options?.notice ?? null);
    setPhase("auth");
    setOpen(true);
  }, []);

  const closeAuth = useCallback(() => {
    setOpen(false);
    setPhase("auth");
  }, []);

  const onFunnelComplete = useCallback(
    (result: { showTour: boolean; mlsNumber: string | null }) => {
      const viewListing = intent === "VIEW_LISTING";
      setOpen(false);
      setPhase("auth");
      if (viewListing && result.showTour && result.mlsNumber) {
        setTourPrompt({ mlsNumber: result.mlsNumber });
      }
    },
    [intent],
  );

  useEffect(() => {
    if (!open) return;
    return acquireScrollLock();
  }, [open]);

  useEffect(() => {
    if (!open || intent === "VIEW_LISTING" || phase === "funnel") return;
    function onKey(event: KeyboardEvent) {
      if (event.key === "Escape") closeAuth();
    }
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [open, closeAuth, intent, phase]);

  useEffect(() => {
    function onOpenSignIn() {
      openAuth({ mode: "sign-in" });
    }
    window.addEventListener("houzzat:open-sign-in", onOpenSignIn);
    return () => window.removeEventListener("houzzat:open-sign-in", onOpenSignIn);
  }, [openAuth]);

  // Bridge SignUpForm success → funnel without prop drilling phase setter into form.
  useEffect(() => {
    function onCaptured() {
      setPhase("funnel");
      setOpen(true);
    }
    window.addEventListener("houzzat:lead-captured", onCaptured);
    return () => window.removeEventListener("houzzat:lead-captured", onCaptured);
  }, []);

  const value = useMemo(
    () => ({
      open,
      mode,
      callbackUrl,
      intent,
      signupPrefill,
      accessNotice,
      openAuth,
      closeAuth,
      setMode,
    }),
    [
      open,
      mode,
      callbackUrl,
      intent,
      signupPrefill,
      accessNotice,
      openAuth,
      closeAuth,
    ],
  );

  return (
    <AuthModalContext.Provider value={value}>
      {children}
      <AuthModalPanel phase={phase} onFunnelComplete={onFunnelComplete} />
      {tourPrompt ? (
        <TourThisHomePrompt mlsNumber={tourPrompt.mlsNumber} />
      ) : null}
    </AuthModalContext.Provider>
  );
}
