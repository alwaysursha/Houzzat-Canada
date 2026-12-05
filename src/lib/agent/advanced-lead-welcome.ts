/**
 * Optional one-time welcome email for an agent-created lead.
 * The checkbox is the agent's send instruction. It is not customer consent,
 * a marketing subscription, or SMS consent. The recorded attestation is the
 * permission required before a message can be sent.
 */

import {
  ctaButton,
  emailLayout,
  escapeHtml,
} from "@/lib/email/layout";
import type { RenderedEmail } from "@/lib/email/templates";

export const WELCOME_EMAIL_STATUSES = [
  "queued",
  "sent",
  "skipped",
  "failed",
] as const;

export type WelcomeEmailStatus = (typeof WELCOME_EMAIL_STATUSES)[number];

export type WelcomeSkipReason =
  | "not_requested"
  | "invalid_email"
  | "permission_missing"
  | "suppressed"
  | "suppression_unknown"
  | "opted_out"
  | "already_sent"
  | "invalid_account_url";

export type WelcomePlan =
  | { send: false; reason: WelcomeSkipReason }
  | { send: true };

export type WelcomeEmailChrome = {
  brandLabel?: string | null;
  brandLogoUrl?: string | null;
  brandPrimaryColor?: string | null;
  brandWebsiteUrl?: string | null;
  footerNote?: string | null;
  footerSignatureHtml?: string | null;
  footerAgentPhotoUrl?: string | null;
  footerAgentPhotoAlt?: string | null;
  agentSignatureText?: string | null;
  presentation?: "high-octane" | null;
  footerOfficePhone?: string | null;
  footerOfficeStreet?: string | null;
  footerOfficeLocality?: string | null;
};

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function planAdvancedLeadWelcome(input: {
  requested: boolean;
  email: string;
  attestationConfirmed: boolean;
  suppressed: boolean | "unknown";
  emailAlertsEnabled: boolean;
  alreadySent: boolean;
  accountUrl: string;
}): WelcomePlan {
  if (!input.requested) return { send: false, reason: "not_requested" };
  if (!EMAIL_RE.test(input.email.trim())) {
    return { send: false, reason: "invalid_email" };
  }
  if (!input.attestationConfirmed) {
    return { send: false, reason: "permission_missing" };
  }
  if (input.suppressed === true) return { send: false, reason: "suppressed" };
  if (input.suppressed === "unknown") {
    return { send: false, reason: "suppression_unknown" };
  }
  if (!input.emailAlertsEnabled) return { send: false, reason: "opted_out" };
  if (input.alreadySent) return { send: false, reason: "already_sent" };
  if (!isTenantAccountUrl(input.accountUrl)) {
    return { send: false, reason: "invalid_account_url" };
  }
  return { send: true };
}

export function renderAdvancedLeadWelcomeEmail(input: {
  name: string;
  businessName: string;
  accountUrl: string;
  profiles: { buyer: boolean; seller: boolean };
  chrome?: WelcomeEmailChrome | null;
}): RenderedEmail {
  const businessName = input.businessName.trim() || "your real estate team";
  const first = welcomeFirstName(input.name);
  const greet = first ? `Hi ${first},` : "Hi,";
  const subject = `Welcome to ${businessName}`;
  const profileLine = profileSentence(input.profiles);
  const textBody = [
    greet,
    "",
    `Welcome to ${businessName}!`,
    "",
    "Your real estate profile has been created, and we're looking forward to helping you with your property journey.",
    "",
    profileLine,
    "",
    "You can explore available properties, save your favourites, manage searches, and access your account through our website.",
    "",
    input.accountUrl,
    "",
    "We look forward to helping you find your next opportunity.",
  ].join("\n");
  const text = withSignature(textBody, input.chrome?.agentSignatureText);
  const chrome = input.chrome;
  const html = emailLayout({
    title: `Welcome to ${businessName}`,
    subtitle: "Your real estate profile has been created.",
    preheader: `Welcome to ${businessName}`,
    subject,
    preheaderBodyText: textBody,
    brandLabel: chrome?.brandLabel ?? businessName,
    brandLogoUrl: chrome?.brandLogoUrl,
    brandPrimaryColor: chrome?.brandPrimaryColor,
    brandWebsiteUrl: chrome?.brandWebsiteUrl,
    footerNote: chrome?.footerNote,
    footerSignatureHtml: chrome?.footerSignatureHtml,
    footerAgentPhotoUrl: chrome?.footerAgentPhotoUrl,
    footerAgentPhotoAlt: chrome?.footerAgentPhotoAlt,
    presentation: chrome?.presentation,
    footerOfficePhone: chrome?.footerOfficePhone,
    footerOfficeStreet: chrome?.footerOfficeStreet,
    footerOfficeLocality: chrome?.footerOfficeLocality,
    bodyHtml: `
      <p style="margin:0 0 12px;color:#115e59">${escapeHtml(greet)}</p>
      <p style="margin:0 0 12px;color:#115e59">Welcome to ${escapeHtml(businessName)}!</p>
      <p style="margin:0 0 12px;color:#115e59">Your real estate profile has been created, and we're looking forward to helping you with your property journey.</p>
      <p style="margin:0 0 12px;color:#115e59">${escapeHtml(profileLine)}</p>
      <p style="margin:0 0 12px;color:#115e59">You can explore available properties, save your favourites, manage searches, and access your account through our website.</p>
      ${ctaButton(input.accountUrl, "Visit Your Account")}
      <p style="margin:16px 0 0;color:#115e59">We look forward to helping you find your next opportunity.</p>
    `,
  });
  return { subject, text, html, kind: "welcome" };
}

export async function runAdvancedLeadWelcome(
  input: {
    requested: boolean;
    email: string;
    name: string;
    attestationConfirmed: boolean;
    profiles: { buyer: boolean; seller: boolean };
    suppressed: boolean | "unknown";
    emailAlertsEnabled: boolean;
    alreadySent: boolean;
    businessName: string;
    accountUrl: string;
    chrome?: WelcomeEmailChrome | null;
  },
  send: (rendered: RenderedEmail) => Promise<{
    status: "sent" | "queued" | "skipped" | "failed" | "suppressed";
  }>,
): Promise<WelcomeEmailStatus> {
  const plan = planAdvancedLeadWelcome(input);
  if (!plan.send) return "skipped";
  const rendered = renderAdvancedLeadWelcomeEmail(input);
  try {
    const result = await send(rendered);
    switch (result.status) {
      case "sent":
        return "sent";
      case "queued":
        return "queued";
      case "skipped":
      case "suppressed":
        return "skipped";
      case "failed":
        return "failed";
      default: {
        const _exhaustive: never = result.status;
        return _exhaustive;
      }
    }
  } catch {
    return "failed";
  }
}

function welcomeFirstName(name: string): string {
  return name.trim().split(/\s+/)[0] ?? "";
}

function profileSentence(profiles: { buyer: boolean; seller: boolean }): string {
  if (profiles.buyer && profiles.seller) {
    return "Your buyer and seller profiles are both available, so you can search for properties and follow your neighbourhood.";
  }
  if (profiles.seller) {
    return "Your seller profile is available, so you can follow your property and neighbourhood from your account.";
  }
  return "Your buyer profile is available, so you can explore properties and keep track of searches that match what you're looking for.";
}

function isTenantAccountUrl(value: string): boolean {
  try {
    const url = new URL(value);
    return (
      url.protocol === "https:" &&
      url.hostname.length > 0 &&
      url.pathname === "/auth/sign-in"
    );
  } catch {
    return false;
  }
}

function withSignature(text: string, signature: string | null | undefined): string {
  const sig = signature?.trim();
  if (!sig) return text;
  return `${text}\n\n--\n${sig}`;
}
