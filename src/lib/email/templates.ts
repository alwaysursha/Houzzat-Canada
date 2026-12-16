import { SITE_NAME, SITE_URL } from "@/lib/constants";
import {
  ctaButton,
  emailLayout,
  escapeAttr,
  escapeHtml,
  infoCard,
  EMAIL_MINT_GRADIENT,
} from "@/lib/email/layout";
import {
  appendAgentSignatureHtml,
  appendAgentSignatureText,
  appendBrandedEmailFooterText,
  normalizeTenantEmailFooterLegalText,
  type EmailBrandChrome,
} from "@/lib/email/tenant-email-brand";
import {
  fillPublishedAreaWatchTemplate,
  type AreaWatchTemplateVars,
} from "@/lib/email/workspace-templates/area-watch";
import {
  fillPublishedAgentEmailTemplate,
  fillPublishedCmaShareTemplate,
  fillPublishedShortlistTemplate,
  type AgentEmailTemplateVars,
  type CmaShareTemplateVars,
  type ShortlistTemplateVars,
} from "@/lib/email/workspace-templates/agent-share-templates";
import {
  fillPublishedSavedSearchDigestTemplate,
  fillPublishedSellerNeighbourhoodDigestTemplate,
  type SavedSearchDigestTemplateVars,
  type SellerNeighbourhoodDigestTemplateVars,
} from "@/lib/email/workspace-templates/digest-templates";
import {
  fillPublishedPropertyWatchTemplate,
  type PropertyWatchTemplateVars,
} from "@/lib/email/workspace-templates/property-watch";
import { getMasterEmailTemplate } from "@/lib/email/workspace-templates/registry";
import type { EmailTemplateContentFields } from "@/lib/email/workspace-templates/types";

/** Same token shape as workspace template validation — Agent Email intro only. */
const AGENT_EMAIL_INTRO_VAR_RE =
  /\{\{\s*([a-zA-Z][a-zA-Z0-9_]*)\s*\}\}/g;

export type RenderedEmail = {
  subject: string;
  text: string;
  html: string;
  kind: string;
};

/** Optional published PROPERTY_WATCH override (Phase 2C-1). Drafts never pass here. */
export type PropertyWatchPublishedTemplateInput = {
  publishedTemplate?: EmailTemplateContentFields | null;
};

/** Optional published AREA_WATCH override (Phase 2C-2). Drafts never pass here. */
export type AreaWatchPublishedTemplateInput = {
  publishedAreaWatchTemplate?: EmailTemplateContentFields | null;
};

/** Optional published SAVED_SEARCH_DIGEST override (Phase 2C-3). Drafts never pass here. */
export type SavedSearchDigestPublishedTemplateInput = {
  publishedSavedSearchDigestTemplate?: EmailTemplateContentFields | null;
};

/** Optional published SELLER_NEIGHBOURHOOD_DIGEST override (Phase 2C-3). Drafts never pass here. */
export type SellerNeighbourhoodDigestPublishedTemplateInput = {
  publishedSellerNeighbourhoodDigestTemplate?: EmailTemplateContentFields | null;
};

/** Optional published AGENT_EMAIL override (Phase 2C-4). Drafts never pass here. */
export type AgentEmailPublishedTemplateInput = {
  publishedAgentEmailTemplate?: EmailTemplateContentFields | null;
};

/** Optional published SHORTLIST override (Phase 2C-4). Drafts never pass here. */
export type ShortlistPublishedTemplateInput = {
  publishedShortlistTemplate?: EmailTemplateContentFields | null;
};

/** Optional published CMA_SHARE override (Phase 2C-4). Drafts never pass here. */
export type CmaSharePublishedTemplateInput = {
  publishedCmaShareTemplate?: EmailTemplateContentFields | null;
};

function layoutBrandProps(brand?: EmailBrandChrome | null) {
  if (!brand) return {};
  return {
    brandLabel: brand.brandLabel ?? undefined,
    brandLogoUrl: brand.brandLogoUrl ?? undefined,
    brandPrimaryColor: brand.brandPrimaryColor ?? undefined,
    brandWebsiteUrl: brand.brandWebsiteUrl ?? undefined,
    footerNote: brand.footerNote ?? undefined,
    footerOfficePhone: brand.footerOfficePhone ?? undefined,
    footerOfficeStreet: brand.footerOfficeStreet ?? undefined,
    footerOfficeLocality: brand.footerOfficeLocality ?? undefined,
    footerSignatureHtml: brand.footerSignatureHtml ?? undefined,
    footerAgentPhotoUrl: brand.footerAgentPhotoUrl ?? undefined,
    footerAgentPhotoAlt: brand.footerAgentPhotoAlt ?? undefined,
    presentation: brand.presentation ?? undefined,
  };
}

/**
 * Append complete branded legal footer to plain text when chrome supplies
 * footerNote (branding ON). No-op when branding is OFF / footerNote absent.
 */
function withBrandedPlainTextFooter(
  text: string,
  chrome?: EmailBrandChrome | null,
): string {
  return appendBrandedEmailFooterText(text, chrome);
}

type WatchOverrideFallback = {
  subject: string;
  introHtml: string;
  introText: string;
  cta: string;
};

type WatchOverrideCopy = {
  subject: string;
  introHtml: string;
  introText: string;
  cta: string;
  paragraphsHtml: string;
  paragraphsText: string;
  brandProps: ReturnType<typeof layoutBrandProps>;
};

function applyFilledWatchOverride(
  filled: {
    subject: string;
    introText: string;
    ctaText: string;
    paragraphs: string[];
    primaryColor: string | null;
  } | null,
  fallback: WatchOverrideFallback,
  brand: EmailBrandChrome | null | undefined,
): WatchOverrideCopy {
  if (!filled) {
    return {
      subject: fallback.subject,
      introHtml: fallback.introHtml,
      introText: fallback.introText,
      cta: fallback.cta,
      paragraphsHtml: "",
      paragraphsText: "",
      brandProps: layoutBrandProps(brand),
    };
  }

  // Empty published fields keep event-specific legacy wording (not registry defaults).
  const subject = filled.subject || fallback.subject;
  const introText = filled.introText || fallback.introText;
  const introHtml = filled.introText
    ? escapeHtml(filled.introText)
    : fallback.introHtml;
  const cta = filled.ctaText || fallback.cta;
  const paragraphsHtml = filled.paragraphs
    .map(
      (p) =>
        `<p style="margin:0 0 12px;color:#115e59;white-space:pre-wrap">${escapeHtml(p)}</p>`,
    )
    .join("");
  const paragraphsText = filled.paragraphs.length
    ? `\n${filled.paragraphs.join("\n\n")}\n`
    : "";

  return {
    subject,
    introHtml,
    introText,
    cta,
    paragraphsHtml,
    paragraphsText,
    brandProps: layoutBrandProps({
      ...brand,
      brandPrimaryColor:
        filled.primaryColor || brand?.brandPrimaryColor || undefined,
    }),
  };
}

function propertyWatchOverrideCopy(
  published: EmailTemplateContentFields | null | undefined,
  vars: PropertyWatchTemplateVars,
  fallback: WatchOverrideFallback,
  brand: EmailBrandChrome | null | undefined,
): WatchOverrideCopy {
  if (!published) return applyFilledWatchOverride(null, fallback, brand);
  return applyFilledWatchOverride(
    fillPublishedPropertyWatchTemplate(published, vars),
    fallback,
    brand,
  );
}

function areaWatchOverrideCopy(
  published: EmailTemplateContentFields | null | undefined,
  vars: AreaWatchTemplateVars,
  fallback: WatchOverrideFallback,
  brand: EmailBrandChrome | null | undefined,
): WatchOverrideCopy {
  if (!published) return applyFilledWatchOverride(null, fallback, brand);
  return applyFilledWatchOverride(
    fillPublishedAreaWatchTemplate(published, vars),
    fallback,
    brand,
  );
}

function savedSearchDigestOverrideCopy(
  published: EmailTemplateContentFields | null | undefined,
  vars: SavedSearchDigestTemplateVars,
  fallback: WatchOverrideFallback,
  brand: EmailBrandChrome | null | undefined,
): WatchOverrideCopy {
  if (!published) return applyFilledWatchOverride(null, fallback, brand);
  return applyFilledWatchOverride(
    fillPublishedSavedSearchDigestTemplate(published, vars),
    fallback,
    brand,
  );
}

function sellerNeighbourhoodDigestOverrideCopy(
  published: EmailTemplateContentFields | null | undefined,
  vars: SellerNeighbourhoodDigestTemplateVars,
  fallback: WatchOverrideFallback,
  brand: EmailBrandChrome | null | undefined,
): WatchOverrideCopy {
  if (!published) return applyFilledWatchOverride(null, fallback, brand);
  return applyFilledWatchOverride(
    fillPublishedSellerNeighbourhoodDigestTemplate(published, vars),
    fallback,
    brand,
  );
}

function agentEmailOverrideCopy(
  published: EmailTemplateContentFields | null | undefined,
  vars: AgentEmailTemplateVars,
  fallback: WatchOverrideFallback,
  brand: EmailBrandChrome | null | undefined,
): WatchOverrideCopy {
  if (!published) return applyFilledWatchOverride(null, fallback, brand);
  return applyFilledWatchOverride(
    fillPublishedAgentEmailTemplate(published, vars),
    fallback,
    brand,
  );
}

function shortlistOverrideCopy(
  published: EmailTemplateContentFields | null | undefined,
  vars: ShortlistTemplateVars,
  fallback: WatchOverrideFallback,
  brand: EmailBrandChrome | null | undefined,
): WatchOverrideCopy {
  if (!published) return applyFilledWatchOverride(null, fallback, brand);
  return applyFilledWatchOverride(
    fillPublishedShortlistTemplate(published, vars),
    fallback,
    brand,
  );
}

function cmaShareOverrideCopy(
  published: EmailTemplateContentFields | null | undefined,
  vars: CmaShareTemplateVars,
  fallback: WatchOverrideFallback,
  brand: EmailBrandChrome | null | undefined,
): WatchOverrideCopy {
  if (!published) return applyFilledWatchOverride(null, fallback, brand);
  return applyFilledWatchOverride(
    fillPublishedCmaShareTemplate(published, vars),
    fallback,
    brand,
  );
}

function money(n: number) {
  if (!Number.isFinite(n)) return "—";
  return new Intl.NumberFormat("en-CA", {
    style: "currency",
    currency: "CAD",
    maximumFractionDigits: 0,
  }).format(n);
}

export function renderVerifyEmail(input: {
  name?: string | null;
  verifyUrl: string;
  chrome?: EmailBrandChrome | null;
}): RenderedEmail {
  const royal = input.chrome?.presentation === "high-octane";
  const brandName = royal
    ? input.chrome?.brandLabel?.trim() || "HIGH OCTANE"
    : SITE_NAME;
  const greet = input.name?.trim() ? `Hi ${input.name.trim()},` : "Hi there,";
  const subject = `Verify your email for ${brandName}`;
  const text = [
    greet,
    "",
    `Please verify your email to keep full access to ${brandName}.`,
    "",
    `Verify (valid 7 days): ${input.verifyUrl}`,
    "",
    "If you did not create this account, you can ignore this email.",
  ].join("\n");
  const html = emailLayout({
    title: "Verify your email",
    subtitle: royal
      ? "Confirm your address to use your account."
      : "Confirm your address to unlock the full Houzzat experience.",
    preheader: `Confirm your ${brandName} account`,
    ...layoutBrandProps(input.chrome),
    bodyHtml: `
      <p style="margin:0 0 12px;color:#115e59">${escapeHtml(greet)}</p>
      <p style="margin:0 0 12px;color:#115e59">Please verify your email address to keep full access to ${escapeHtml(brandName)} — saved homes, alerts, and client tools.</p>
      ${ctaButton(input.verifyUrl, "Verify email")}
      <p style="margin:16px 0 0;font-size:13px;color:#047857">This link expires in 7 days. If you didn’t create an account, you can ignore this message.</p>
    `,
  });
  return { subject, text, html, kind: "verify_email" };
}

export function renderWelcomeEmail(input: {
  name?: string | null;
  chrome?: EmailBrandChrome | null;
}): RenderedEmail {
  const royal = input.chrome?.presentation === "high-octane";
  const brandName = royal
    ? input.chrome?.brandLabel?.trim() || "HIGH OCTANE"
    : SITE_NAME;
  const greet = input.name?.trim() ? `Welcome, ${input.name.trim()}` : "Welcome";
  const subject = `Welcome to ${brandName}`;
  const origin = input.chrome?.brandWebsiteUrl?.trim() || SITE_URL;
  const searchUrl = royal ? `${origin.replace(/\/$/, "")}/` : `${SITE_URL}/search`;
  const text = [
    `${greet},`,
    "",
    royal
      ? `Thanks for joining ${brandName}. You can search homes, save favourites, and get alerts when the market moves.`
      : `Thanks for joining ${SITE_NAME}. You can search homes, save favourites, and get alerts when the market moves.`,
    "",
    `Start searching: ${searchUrl}`,
  ].join("\n");
  const html = emailLayout({
    title: greet,
    subtitle: royal
      ? "Your account is ready."
      : "Your account is ready — start exploring GTA homes.",
    preheader: `Your ${brandName} account is ready`,
    ...layoutBrandProps(input.chrome),
    bodyHtml: `
      <p style="margin:0 0 12px;color:#115e59">Thanks for joining ${escapeHtml(brandName)}. ${
        royal
          ? "Search homes, save the ones you love, and get notified when prices change or a new listing matches what you’re watching."
          : "Search the GTA, save homes you love, and get notified when prices change or new listings match what you’re watching."
      }</p>
      ${ctaButton(searchUrl, "Browse homes")}
      <p style="margin:16px 0 0;font-size:13px;color:#047857">Tip: turn on email alerts in your account so you never miss a price drop on a watched home.</p>
    `,
  });
  return { subject, text, html, kind: "welcome" };
}

export function renderContactUpdateRequestEmail(input: {
  name?: string | null;
  channel: "email" | "phone";
  accountUrl: string;
  preferencesManageUrl?: string | null;
  unsubscribeIntentUrl?: string | null;
}): RenderedEmail {
  const greet = input.name?.trim() ? `Hi ${input.name.trim()},` : "Hi there,";
  const field = input.channel === "phone" ? "phone number" : "email address";
  const subject = `Please confirm your ${field}`;
  const text = [
    greet,
    "",
    `Your agent asked you to confirm the ${field} on your ${SITE_NAME} account so they can reach you about showings and updates.`,
    "",
    `Update your details: ${input.accountUrl}`,
  ].join("\n");
  const html = emailLayout({
    title: "Please confirm your contact details",
    subtitle: `Your agent needs the right ${field} to reach you.`,
    preheader: `Confirm your ${field} on ${SITE_NAME}`,
    bodyHtml: `
      <p style="margin:0 0 12px;color:#115e59">${escapeHtml(greet)}</p>
      <p style="margin:0 0 12px;color:#115e59">Your agent asked you to confirm the ${escapeHtml(field)} on your ${escapeHtml(SITE_NAME)} account. This helps them contact you about showings, offers, and listing updates.</p>
      ${ctaButton(input.accountUrl, "Update contact details")}
      <p style="margin:16px 0 0;font-size:13px;color:#047857">It only takes a moment. You can also update this the next time you visit ${escapeHtml(SITE_NAME)}.</p>
    `,
    preferencesManageUrl: input.preferencesManageUrl,
    unsubscribeIntentUrl: input.unsubscribeIntentUrl,
  });
  return { subject, text, html, kind: "contact_update_request" };
}

export function renderLeadInfoUpdatedEmail(input: {
  clientLabel: string;
  changeLabels: string[];
  leadUrl: string;
}): RenderedEmail {
  const summary = input.changeLabels.filter(Boolean).join(", ");
  const subject = summary
    ? `${input.clientLabel} updated their lead information: ${summary}`
    : `${input.clientLabel} updated their lead information`;
  const text = [
    subject,
    "",
    "Open the lead in HouzzatPRO for details. This notice lists what changed, not the new values.",
    "",
    `Open in HouzzatPRO: ${input.leadUrl}`,
  ].join("\n");
  const html = emailLayout({
    title: "Lead information updated",
    subtitle: subject,
    preheader: subject,
    bodyHtml: `
      <p style="margin:0 0 12px;color:#115e59">${escapeHtml(input.clientLabel)} updated their lead information${
        summary ? `: ${escapeHtml(summary)}` : ""
      }.</p>
      ${infoCard("This notice identifies what changed. Open the lead for the current details.")}
      ${ctaButton(input.leadUrl, "Open lead in HouzzatPRO")}
    `,
  });
  return { subject, text, html, kind: "lead_info_updated" };
}

export function renderCustomerAlertOffStaffEmail(input: {
  clientLabel: string;
  leadUrl: string;
}): RenderedEmail {
  const subject = "Customer turned off email alerts";
  const text = [
    `${input.clientLabel} turned off optional email alerts.`,
    "",
    "This customer will no longer receive optional listing and alert emails.",
    "",
    `Open the lead in HouzzatPRO: ${input.leadUrl}`,
  ].join("\n");
  const html = emailLayout({
    title: "Customer turned off email alerts",
    subtitle: `${input.clientLabel} disabled optional email alerts.`,
    preheader: subject,
    bodyHtml: `
      <p style="margin:0 0 12px;color:#115e59">${escapeHtml(input.clientLabel)} turned off optional email alerts.</p>
      ${infoCard("This customer will no longer receive optional listing and alert emails.")}
      ${ctaButton(input.leadUrl, "Open lead in HouzzatPRO")}
    `,
  });
  return { subject, text, html, kind: "customer_alert_change" };
}

export function renderStaffContactUpdatedEmail(input: {
  clientLabel: string;
  fields: Array<"email" | "phone">;
  email?: string | null;
  phone?: string | null;
  leadUrl: string;
}): RenderedEmail {
  const fieldLabel =
    input.fields.length === 2
      ? "email and phone number"
      : input.fields[0] === "phone"
        ? "phone number"
        : "email address";
  const subject = `${input.clientLabel} updated their ${fieldLabel}`;
  const detailLines = [
    input.fields.includes("email") && input.email
      ? `Email: ${input.email}`
      : null,
    input.fields.includes("phone") && input.phone
      ? `Phone: ${input.phone}`
      : null,
  ].filter((line): line is string => Boolean(line));
  const text = [
    subject,
    "",
    ...detailLines,
    "",
    `Open in HouzzatPRO: ${input.leadUrl}`,
  ].join("\n");
  const html = emailLayout({
    title: "Contact details updated",
    subtitle: `${input.clientLabel} confirmed their ${fieldLabel}.`,
    preheader: subject,
    bodyHtml: `
      <p style="margin:0 0 12px;color:#115e59">${escapeHtml(input.clientLabel)} updated the ${escapeHtml(fieldLabel)} on their ${escapeHtml(SITE_NAME)} account.</p>
      ${
        detailLines.length
          ? infoCard(detailLines.map((line) => escapeHtml(line)).join("<br/>"))
          : ""
      }
      ${ctaButton(input.leadUrl, "Open lead in HouzzatPRO")}
    `,
  });
  return { subject, text, html, kind: "staff_contact_updated" };
}

export function renderPasswordResetEmail(input: {
  name?: string | null;
  resetUrl: string;
  siteName?: string | null;
  chrome?: EmailBrandChrome | null;
}): RenderedEmail {
  const brand =
    input.chrome?.presentation === "high-octane"
      ? input.chrome.brandLabel?.trim() || input.siteName?.trim() || "HIGH OCTANE"
      : input.siteName?.trim() || SITE_NAME;
  const greet = input.name?.trim() ? `Hi ${input.name.trim()},` : "Hi there,";
  const subject = `Reset your ${brand} password`;
  const text = [
    greet,
    "",
    `Reset your password using this link (expires soon):`,
    input.resetUrl,
    "",
    "If you didn’t request this, ignore this email.",
  ].join("\n");
  const html = emailLayout({
    title: "Reset your password",
    subtitle: "Use the secure link below to choose a new password.",
    preheader: "Password reset link inside",
    ...layoutBrandProps(input.chrome),
    bodyHtml: `
      <p style="margin:0 0 12px;color:#115e59">${escapeHtml(greet)}</p>
      <p style="margin:0 0 12px;color:#115e59">We received a request to reset your ${escapeHtml(brand)} password.</p>
      ${ctaButton(input.resetUrl, "Reset password")}
      <p style="margin:16px 0 0;font-size:13px;color:#047857">If you didn’t ask for this, you can safely ignore this email.</p>
    `,
  });
  return { subject, text, html, kind: "password_reset" };
}

function orgRoleLabel(role: string) {
  if (role === "OWNER") return "Owner";
  if (role === "ADMIN") return "Team admin";
  if (role === "AGENT") return "Agent";
  return role;
}

export function renderTeamInviteEmail(input: {
  orgName: string;
  role: string;
  inviteUrl: string;
  invitedByName?: string | null;
  /** When true, membership was already created (existing agent). */
  alreadyMember?: boolean;
  /** Existing Houzzat buyer/seller account will convert to agent. */
  convertsConsumerAccount?: boolean;
  consumerLabels?: Array<"buyer" | "seller">;
  expiresAt?: Date | string | null;
  /** Tenant display name (primary brand). Defaults to orgName. */
  tenantDisplayName?: string | null;
  tenantLogoUrl?: string | null;
  tenantPrimaryColor?: string | null;
  emailPresentation?: "high-octane" | null;
  brandWebsiteUrl?: string | null;
}): RenderedEmail {
  const roleLabel = orgRoleLabel(input.role);
  const inviter = input.invitedByName?.trim() || null;
  const brand =
    input.tenantDisplayName?.trim() || input.orgName.trim() || "your brokerage";
  const accent = input.tenantPrimaryColor?.trim() || "#0F766E";
  const subject = input.alreadyMember
    ? `You’re on the ${brand} team`
    : `You’re invited to join ${brand}`;
  const expireLabel = input.expiresAt
    ? new Date(input.expiresAt).toLocaleDateString("en-CA", {
        year: "numeric",
        month: "short",
        day: "numeric",
      })
    : null;
  const labels = input.consumerLabels?.length
    ? input.consumerLabels
    : input.convertsConsumerAccount
      ? (["buyer"] as Array<"buyer" | "seller">)
      : [];
  const consumerText = labels
    .map((l) => (l === "seller" ? "seller (/owner)" : "buyer (/account)"))
    .join(" and ");

  const convertNotice = labels.length
    ? `Important: accepting this invite disables your ${consumerText} profile and activates your agent CRM (/agent).`
    : null;

  const text = input.alreadyMember
    ? [
        `You’ve been added to ${brand} as ${roleLabel}${inviter ? ` by ${inviter}` : ""}.`,
        "",
        `Open your CRM: ${SITE_URL}/agent`,
        "",
        "Powered by HouzzatPRO",
      ].join("\n")
    : [
        `You’ve been invited to join ${brand} as ${roleLabel}${inviter ? ` by ${inviter}` : ""}.`,
        convertNotice ?? "",
        "",
        `Accept your invite (create an account or sign in):`,
        input.inviteUrl,
        expireLabel ? `\nThis invite expires ${expireLabel}.` : "",
        "",
        "Powered by HouzzatPRO",
      ]
        .filter(Boolean)
        .join("\n");

  const html = emailLayout({
    title: input.alreadyMember ? "Welcome to the team" : "You’re invited",
    subtitle: input.alreadyMember
      ? `Your ${brand} CRM seat is ready.`
      : `Join ${brand}.`,
    preheader: subject,
    brandLabel: brand,
    brandLogoUrl: input.tenantLogoUrl,
    brandPrimaryColor: accent,
    brandWebsiteUrl: input.brandWebsiteUrl,
    footerNote: "Powered by HouzzatPRO",
    presentation: input.emailPresentation,
    bodyHtml: `
      <p style="margin:0 0 12px;color:#115e59">
        ${
          input.alreadyMember
            ? `You’ve been added to <strong style="color:#064e3b">${escapeHtml(brand)}</strong> as <strong style="color:#064e3b">${escapeHtml(roleLabel)}</strong>${inviter ? ` by ${escapeHtml(inviter)}` : ""}.`
            : `${inviter ? `<strong style="color:#064e3b">${escapeHtml(inviter)}</strong> invited you` : "You’ve been invited"} to join <strong style="color:#064e3b">${escapeHtml(brand)}</strong> as <strong style="color:#064e3b">${escapeHtml(roleLabel)}</strong>.`
        }
      </p>
      ${infoCard(`
        <p style="margin:0;font-size:14px;color:#115e59"><strong style="color:#064e3b">Team:</strong> ${escapeHtml(brand)}</p>
        <p style="margin:8px 0 0;font-size:14px;color:#115e59"><strong style="color:#064e3b">Role:</strong> ${escapeHtml(roleLabel)}</p>
        ${expireLabel && !input.alreadyMember ? `<p style="margin:8px 0 0;font-size:13px;color:#047857">Invite expires ${escapeHtml(expireLabel)}</p>` : ""}
      `)}
      ${
        convertNotice && !input.alreadyMember
          ? `<p style="margin:0 0 16px;padding:12px 14px;background:#fff7ed;border:1px solid #fdba74;border-radius:10px;font-size:13px;line-height:1.45;color:#9a3412"><strong>Profile change:</strong> ${escapeHtml(convertNotice)}</p>`
          : ""
      }
      ${
        input.alreadyMember
          ? ctaButton(`${SITE_URL}/agent`, "Open CRM")
          : `${ctaButton(input.inviteUrl, "Accept invite")}
      <p style="margin:16px 0 0;font-size:13px;color:#047857">New here? The link lets you create your agent account with this email. Already have an account? Sign in on that page to join the team.</p>`
      }
    `,
  });
  return { subject, text, html, kind: "team_invite" };
}

type ListingCardExtras = {
  imageUrl?: string | null;
  bedsLabel?: string | null;
  bathsLabel?: string | null;
  sqftLabel?: string | null;
};

export function renderPriceReductionEmail(
  input: {
    name?: string | null;
    addressLine: string;
    city: string;
    mlsNumber: string;
    oldPrice: number;
    newPrice: number;
    listingUrl: string;
    unsubscribeUrl?: string | null;
    preferencesManageUrl?: string | null;
    unsubscribeIntentUrl?: string | null;
  } & ListingCardExtras &
    EmailBrandChrome &
    PropertyWatchPublishedTemplateInput,
): RenderedEmail {
  const greet = input.name?.trim() ? `Hi ${input.name.trim()},` : "Hi there,";
  const drop = input.oldPrice - input.newPrice;
  const override = propertyWatchOverrideCopy(
    input.publishedTemplate,
    {
      recipientName: input.name,
      tenantName: input.brandLabel,
      agentName: input.agentFromLabel,
      addressLine: input.addressLine,
      city: input.city,
      mlsNumber: input.mlsNumber,
    },
    {
      subject: `Price reduced · ${input.addressLine}`,
      introHtml:
        "A property on your watch list just reduced its price.",
      introText: "A home you’re watching dropped in price.",
      cta: "View listing",
    },
    input,
  );
  const subject = override.subject;
  const text = withBrandedPlainTextFooter(
    appendAgentSignatureText(
      [
        greet,
        "",
        override.introText,
        override.paragraphsText.trim(),
        `${input.addressLine}, ${input.city} (${input.mlsNumber})`,
        `${money(input.oldPrice)} → ${money(input.newPrice)} (−${money(drop)})`,
        "",
        input.listingUrl,
      ]
        .filter((line, i, arr) => !(line === "" && arr[i - 1] === ""))
        .join("\n"),
      input.agentSignatureText,
    ),
    input,
  );
  const html = emailLayout({
    title: "Price reduced",
    subject,
    subtitle: override.introText,
    preheader: `${input.addressLine} is now ${money(input.newPrice)}`,
    preheaderBodyText: override.introText,
    unsubscribeUrl: input.unsubscribeUrl,
    preferencesManageUrl: input.preferencesManageUrl,
    unsubscribeIntentUrl: input.unsubscribeIntentUrl,
    ...override.brandProps,
    bodyHtml: appendAgentSignatureHtml(
      `
      <p style="margin:0 0 12px;color:#115e59">${escapeHtml(greet)}</p>
      <p style="margin:0 0 12px;color:#115e59">${override.introHtml}</p>
      ${override.paragraphsHtml}
      ${renderEmailPropertyCard({
        mlsNumber: input.mlsNumber,
        addressLine: input.addressLine,
        city: input.city,
        priceLabel: money(input.newPrice),
        listingUrl: input.listingUrl,
        imageUrl: input.imageUrl,
        bedsLabel: input.bedsLabel,
        bathsLabel: input.bathsLabel,
        sqftLabel: input.sqftLabel,
        badgeLabel: "Price drop",
        priceNote: `Was ${money(input.oldPrice)} · Down ${money(drop)}`,
      })}
      ${ctaButton(input.listingUrl, override.cta)}
    `,
      input.agentSignatureHtml,
    ),
  });
  return { subject, text, html, kind: "price_reduction" };
}

export function renderSoldAlertEmail(
  input: {
    name?: string | null;
    addressLine: string;
    city: string;
    mlsNumber: string;
    statusLabel: string;
    priceLabel: string;
    listingUrl: string;
    unsubscribeUrl?: string | null;
    preferencesManageUrl?: string | null;
    unsubscribeIntentUrl?: string | null;
    /** Area name when this sold alert originates from Area Watch. */
    areaName?: string | null;
  } & ListingCardExtras &
    EmailBrandChrome &
    PropertyWatchPublishedTemplateInput &
    AreaWatchPublishedTemplateInput,
): RenderedEmail {
  const greet = input.name?.trim() ? `Hi ${input.name.trim()},` : "Hi there,";
  const soldFallback = {
    subject: `${input.statusLabel} · ${input.addressLine}`,
    introHtml: "A property you’re watching changed status.",
    introText: `A watched home is now ${input.statusLabel.toLowerCase()}.`,
    cta: "View details",
  };
  // Category isolation: never mix PROPERTY_WATCH and AREA_WATCH overrides.
  // If both are somehow provided, fall back to legacy event copy.
  const hasProperty = Boolean(input.publishedTemplate);
  const hasArea = Boolean(input.publishedAreaWatchTemplate);
  const override =
    hasProperty && hasArea
      ? applyFilledWatchOverride(null, soldFallback, input)
      : hasArea
        ? areaWatchOverrideCopy(
            input.publishedAreaWatchTemplate,
            {
              recipientName: input.name,
              tenantName: input.brandLabel,
              agentName: input.agentFromLabel,
              areaName: input.areaName,
              addressLine: input.addressLine,
              city: input.city,
              mlsNumber: input.mlsNumber,
            },
            soldFallback,
            input,
          )
        : propertyWatchOverrideCopy(
            input.publishedTemplate,
            {
              recipientName: input.name,
              tenantName: input.brandLabel,
              agentName: input.agentFromLabel,
              addressLine: input.addressLine,
              city: input.city,
              mlsNumber: input.mlsNumber,
            },
            soldFallback,
            input,
          );
  const subject = override.subject;
  const text = withBrandedPlainTextFooter(
    appendAgentSignatureText(
      [
        greet,
        "",
        override.introText,
        override.paragraphsText.trim(),
        `${input.addressLine}, ${input.city} (${input.mlsNumber})`,
        input.priceLabel,
        "",
        input.listingUrl,
      ]
        .filter((line, i, arr) => !(line === "" && arr[i - 1] === ""))
        .join("\n"),
      input.agentSignatureText,
    ),
    input,
  );
  const html = emailLayout({
    title: input.statusLabel,
    subject,
    subtitle: override.introText,
    preheader: `${input.addressLine} · ${input.statusLabel}`,
    preheaderBodyText: override.introText,
    unsubscribeUrl: input.unsubscribeUrl,
    preferencesManageUrl: input.preferencesManageUrl,
    unsubscribeIntentUrl: input.unsubscribeIntentUrl,
    ...override.brandProps,
    bodyHtml: appendAgentSignatureHtml(
      `
      <p style="margin:0 0 12px;color:#115e59">${escapeHtml(greet)}</p>
      <p style="margin:0 0 12px;color:#115e59">${override.introHtml}</p>
      ${override.paragraphsHtml}
      ${renderEmailPropertyCard({
        mlsNumber: input.mlsNumber,
        addressLine: input.addressLine,
        city: input.city,
        priceLabel: input.priceLabel,
        listingUrl: input.listingUrl,
        imageUrl: input.imageUrl,
        bedsLabel: input.bedsLabel,
        bathsLabel: input.bathsLabel,
        sqftLabel: input.sqftLabel,
        badgeLabel: input.statusLabel,
      })}
      ${ctaButton(input.listingUrl, override.cta)}
    `,
      input.agentSignatureHtml,
    ),
  });
  return { subject, text, html, kind: "sold_alert" };
}

export function renderJustListedEmail(
  input: {
    name?: string | null;
    areaName: string;
    addressLine: string;
    city: string;
    mlsNumber: string;
    price: number;
    listingUrl: string;
    unsubscribeUrl?: string | null;
    preferencesManageUrl?: string | null;
    unsubscribeIntentUrl?: string | null;
  } & ListingCardExtras &
    EmailBrandChrome &
    AreaWatchPublishedTemplateInput,
): RenderedEmail {
  const greet = input.name?.trim() ? `Hi ${input.name.trim()},` : "Hi there,";
  const override = areaWatchOverrideCopy(
    input.publishedAreaWatchTemplate,
    {
      recipientName: input.name,
      tenantName: input.brandLabel,
      agentName: input.agentFromLabel,
      areaName: input.areaName,
      addressLine: input.addressLine,
      city: input.city,
      mlsNumber: input.mlsNumber,
    },
    {
      subject: `Just listed in ${input.areaName}`,
      introHtml: `A new home matched your area alert for <strong style="color:#064e3b">${escapeHtml(input.areaName)}</strong>.`,
      introText: `New listing in ${input.areaName}:`,
      cta: "View listing",
    },
    input,
  );
  const subject = override.subject;
  const text = withBrandedPlainTextFooter(
    appendAgentSignatureText(
      [
        greet,
        "",
        override.introText,
        override.paragraphsText.trim(),
        `${input.addressLine}, ${input.city} · ${money(input.price)} (${input.mlsNumber})`,
        "",
        input.listingUrl,
      ]
        .filter((line, i, arr) => !(line === "" && arr[i - 1] === ""))
        .join("\n"),
      input.agentSignatureText,
    ),
    input,
  );
  const html = emailLayout({
    title: `Just listed · ${input.areaName}`,
    subject,
    subtitle: override.introText,
    preheader: `${input.addressLine} · ${money(input.price)}`,
    preheaderBodyText: override.introText,
    unsubscribeUrl: input.unsubscribeUrl,
    preferencesManageUrl: input.preferencesManageUrl,
    unsubscribeIntentUrl: input.unsubscribeIntentUrl,
    ...override.brandProps,
    bodyHtml: appendAgentSignatureHtml(
      `
      <p style="margin:0 0 12px;color:#115e59">${escapeHtml(greet)}</p>
      <p style="margin:0 0 12px;color:#115e59">${override.introHtml}</p>
      ${override.paragraphsHtml}
      ${renderEmailPropertyCard({
        mlsNumber: input.mlsNumber,
        addressLine: input.addressLine,
        city: input.city,
        priceLabel: money(input.price),
        listingUrl: input.listingUrl,
        imageUrl: input.imageUrl,
        bedsLabel: input.bedsLabel,
        bathsLabel: input.bathsLabel,
        sqftLabel: input.sqftLabel,
        badgeLabel: "New listing",
      })}
      ${ctaButton(input.listingUrl, override.cta)}
    `,
      input.agentSignatureHtml,
    ),
  });
  return { subject, text, html, kind: "just_listed" };
}

export function renderPropertyUpdateEmail(
  input: {
    name?: string | null;
    title: string;
    addressLine: string;
    city: string;
    mlsNumber: string;
    changes: string[];
    listingUrl: string;
    unsubscribeUrl?: string | null;
    preferencesManageUrl?: string | null;
    unsubscribeIntentUrl?: string | null;
  } & ListingCardExtras &
    EmailBrandChrome &
    PropertyWatchPublishedTemplateInput,
): RenderedEmail {
  const greet = input.name?.trim() ? `Hi ${input.name.trim()},` : "Hi there,";
  const override = propertyWatchOverrideCopy(
    input.publishedTemplate,
    {
      recipientName: input.name,
      tenantName: input.brandLabel,
      agentName: input.agentFromLabel,
      addressLine: input.addressLine,
      city: input.city,
      mlsNumber: input.mlsNumber,
    },
    {
      subject: input.title,
      introHtml: "There’s an update on a home you’re watching.",
      introText: input.title,
      cta: "View listing",
    },
    input,
  );
  const subject = override.subject;
  const text = withBrandedPlainTextFooter(
    appendAgentSignatureText(
      [
        greet,
        "",
        override.introText,
        override.paragraphsText.trim(),
        `${input.addressLine}, ${input.city} (${input.mlsNumber})`,
        ...input.changes,
        "",
        input.listingUrl,
      ]
        .filter((line, i, arr) => !(line === "" && arr[i - 1] === ""))
        .join("\n"),
      input.agentSignatureText,
    ),
    input,
  );
  const html = emailLayout({
    title: "Property update",
    subject,
    subtitle: override.introText,
    preheader: `${input.addressLine} · ${input.title}`,
    preheaderBodyText: override.introText,
    unsubscribeUrl: input.unsubscribeUrl,
    preferencesManageUrl: input.preferencesManageUrl,
    unsubscribeIntentUrl: input.unsubscribeIntentUrl,
    ...override.brandProps,
    bodyHtml: appendAgentSignatureHtml(
      `
      <p style="margin:0 0 12px;color:#115e59">${escapeHtml(greet)}</p>
      <p style="margin:0 0 12px;color:#115e59">${override.introHtml}</p>
      ${override.paragraphsHtml}
      ${renderEmailPropertyCard({
        mlsNumber: input.mlsNumber,
        addressLine: input.addressLine,
        city: input.city,
        priceLabel: "Updated listing",
        listingUrl: input.listingUrl,
        imageUrl: input.imageUrl,
        bedsLabel: input.bedsLabel,
        bathsLabel: input.bathsLabel,
        sqftLabel: input.sqftLabel,
        badgeLabel: "Update",
        detailLines: input.changes,
      })}
      ${ctaButton(input.listingUrl, override.cta)}
    `,
      input.agentSignatureHtml,
    ),
  });
  return { subject, text, html, kind: "property_update" };
}

export function renderShortlistEmail(
  input: {
    name?: string | null;
    agentName: string;
    shareUrl: string;
    note?: string | null;
    listings?: EmailPropertyCard[];
    /** Fallback text lines when structured listings are not provided. */
    listingLines?: string[];
    preferencesManageUrl?: string | null;
    unsubscribeIntentUrl?: string | null;
  } & EmailBrandChrome &
    ShortlistPublishedTemplateInput,
): RenderedEmail {
  const greet = input.name?.trim() ? `Hi ${input.name.trim()},` : "Hi there,";
  const cards = input.listings ?? [];
  const count = cards.length || (input.listingLines?.length ?? 0);
  const hasCustomIntro = Boolean(
    input.publishedShortlistTemplate?.introText?.trim(),
  );
  const legacyIntroHtml = `<strong style="color:#064e3b">${escapeHtml(input.agentName)}</strong> put together a shortlist of homes that match what you’ve been looking at.`;
  const override = shortlistOverrideCopy(
    input.publishedShortlistTemplate,
    {
      recipientName: input.name,
      tenantName: input.brandLabel,
      agentName: input.agentName,
      listingCount: count,
    },
    {
      subject: `${count} home${count === 1 ? "" : "s"} for you`,
      introHtml: legacyIntroHtml,
      introText: `${input.agentName} put together a shortlist for you.`,
      cta: "View shortlist",
    },
    input,
  );
  const subject = override.subject;
  const textLines =
    cards.length > 0
      ? cards.map(
          (l) =>
            `• ${l.addressLine}, ${l.city} · ${l.priceLabel} — ${l.listingUrl}`,
        )
      : (input.listingLines ?? []);
  const text = withBrandedPlainTextFooter(
    appendAgentSignatureText(
      [
        greet,
        "",
        override.introText,
        override.paragraphsText.trim(),
        input.note ? `\n${input.note}\n` : "",
        `View all: ${input.shareUrl}`,
        "",
        ...textLines,
      ]
        .filter((line, i, arr) => !(line === "" && arr[i - 1] === ""))
        .join("\n"),
      input.agentSignatureText,
    ),
    input,
  );
  const html = emailLayout({
    title: "Homes selected for you",
    subject,
    subtitle: hasCustomIntro
      ? override.introText
      : `${input.agentName} put together a shortlist for you.`,
    preheader: `${input.agentName} shared a shortlist`,
    preheaderBodyText: input.note?.trim() || override.introText,
    ...override.brandProps,
    bodyHtml: appendAgentSignatureHtml(
      `
      <p style="margin:0 0 12px;color:#115e59">${escapeHtml(greet)}</p>
      <p style="margin:0 0 12px;color:#115e59">${override.introHtml}</p>
      ${override.paragraphsHtml}
      ${input.note ? infoCard(`<p style="margin:0;color:#115e59">${escapeHtml(input.note)}</p>`) : ""}
      ${cards.map((l) => renderEmailPropertyCard(l)).join("")}
      ${
        cards.length === 0 && input.listingLines?.length
          ? `<ol style="margin:0;padding-left:18px;color:#115e59">${input.listingLines.map((line) => `<li style="margin:0 0 8px">${escapeHtml(line)}</li>`).join("")}</ol>`
          : ""
      }
      ${ctaButton(input.shareUrl, override.cta)}
    `,
      input.agentSignatureHtml,
    ),
    preferencesManageUrl: input.preferencesManageUrl,
    unsubscribeIntentUrl: input.unsubscribeIntentUrl,
  });
  return { subject, text, html, kind: "shortlist" };
}

/**
 * True when agent-authored body already opens with a salutation so the
 * renderer should not inject another "Hi {name}," / "Hi there," line.
 * Word-boundary match only — does not treat Higher / History / HelloWorld
 * as greetings. Leading whitespace and line breaks are ignored.
 */
function agentBodyStartsWithSalutation(body: string): boolean {
  return /^\s*(hi|hello|hey|dear)\b/i.test(body);
}

/**
 * True when a published AGENT_EMAIL intro references allowed variables that
 * have no usable value. Callers must fall back to the legacy subtitle rather
 * than rendering hole-filled copy like "A personal note from  at .".
 * Does not invent identity values. Scoped to Agent Email intros only.
 */
function agentEmailPublishedIntroVarsUnavailable(
  introTemplate: string,
  values: AgentEmailTemplateVars,
): boolean {
  const allowed = new Set(
    getMasterEmailTemplate("AGENT_EMAIL")?.allowedVariables ?? [],
  );
  const valueMap: Record<string, string | number | null | undefined> = {
    recipientName: values.recipientName,
    tenantName: values.tenantName,
    agentName: values.agentName,
  };
  for (const match of introTemplate.matchAll(AGENT_EMAIL_INTRO_VAR_RE)) {
    const name = match[1];
    if (!name || !allowed.has(name)) continue;
    const raw = valueMap[name];
    if (raw == null || !String(raw).trim()) return true;
  }
  return false;
}

export function renderAgentMessageEmail(
  input: {
    name?: string | null;
    subject: string;
    body: string;
    listings?: EmailPropertyCard[];
    preferencesManageUrl?: string | null;
    unsubscribeIntentUrl?: string | null;
  } & EmailBrandChrome &
    AgentEmailPublishedTemplateInput,
): RenderedEmail {
  // Agent-authored subject and body always win — never replaced by templates.
  const agentSubject = input.subject;
  const agentBody = input.body;
  const greet = input.name?.trim() ? `Hi ${input.name.trim()},` : "Hi there,";
  const injectGreeting = !agentBodyStartsWithSalutation(agentBody);
  const paragraphs = agentBody
    .split(/\n{2,}/)
    .map((p) => p.trim())
    .filter(Boolean);
  const cards = input.listings ?? [];
  const fromLabel = input.agentFromLabel?.trim();
  const legacySubtitle = fromLabel
    ? `A message from ${fromLabel}.`
    : "A message from your Houzzat agent.";
  const templateVars: AgentEmailTemplateVars = {
    recipientName: input.name,
    tenantName: input.brandLabel,
    agentName: fromLabel || input.agentFromLabel,
  };
  const publishedIntroTemplate =
    input.publishedAgentEmailTemplate?.introText?.trim() ?? "";
  const override = agentEmailOverrideCopy(
    input.publishedAgentEmailTemplate,
    templateVars,
    {
      // Fallback subject unused — agent subject always applied below.
      subject: agentSubject,
      introHtml: escapeHtml(legacySubtitle),
      introText: legacySubtitle,
      cta: "",
    },
    input,
  );
  // Prefer published intro only when every referenced allowed variable resolves.
  // Same decision for HTML subtitle and any plain-text use of override.introText.
  const usePublishedIntro =
    Boolean(publishedIntroTemplate) &&
    !agentEmailPublishedIntroVarsUnavailable(
      publishedIntroTemplate,
      templateVars,
    );
  const subtitle = usePublishedIntro ? override.introText : legacySubtitle;
  const wrapperParagraphsText = override.paragraphsText.trim();
  const textParts: string[] = [];
  if (injectGreeting) textParts.push(greet);
  if (wrapperParagraphsText) textParts.push(wrapperParagraphsText);
  textParts.push(agentBody);
  const text = withBrandedPlainTextFooter(
    appendAgentSignatureText(
      textParts.join("\n\n"),
      input.agentSignatureText,
    ),
    input,
  );
  const greetHtml = injectGreeting
    ? `<p style="margin:0 0 12px;color:#115e59">${escapeHtml(greet)}</p>`
    : "";
  const html = emailLayout({
    title: agentSubject,
    subject: agentSubject,
    subtitle,
    // Prefer agent body as inbox preview — never echo the subject/H1.
    preheaderBodyText: agentBody,
    ...override.brandProps,
    bodyHtml: appendAgentSignatureHtml(
      `
      ${greetHtml}
      ${override.paragraphsHtml}
      ${paragraphs.map((p) => `<p style="margin:0 0 12px;white-space:pre-wrap;color:#115e59">${escapeHtml(p)}</p>`).join("")}
      ${cards.map((l) => renderEmailPropertyCard(l)).join("")}
    `,
      input.agentSignatureHtml,
    ),
    preferencesManageUrl: input.preferencesManageUrl,
    unsubscribeIntentUrl: input.unsubscribeIntentUrl,
  });
  return {
    subject: agentSubject,
    text,
    html,
    kind: "agent_message",
  };
}

export function renderNewsletterEmail(input: {
  name?: string | null;
  subject: string;
  headline: string;
  bodyHtml: string;
  ctaUrl?: string | null;
  ctaLabel?: string | null;
  unsubscribeUrl?: string | null;
  preferencesManageUrl?: string | null;
  unsubscribeIntentUrl?: string | null;
} & EmailBrandChrome): RenderedEmail {
  const greet = input.name?.trim() ? `Hi ${input.name.trim()},` : "Hi there,";
  const text = [
    greet,
    "",
    input.headline,
    "",
    input.bodyHtml.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim(),
    input.ctaUrl ? `\n${input.ctaUrl}` : "",
  ].join("\n");
  const html = emailLayout({
    title: input.headline,
    subtitle:
      input.presentation === "high-octane"
        ? `Notes from ${input.brandLabel?.trim() || "HIGH OCTANE"}.`
        : "Fresh market notes from Houzzat.",
    preheader: input.subject,
    unsubscribeUrl: input.unsubscribeUrl,
    preferencesManageUrl: input.preferencesManageUrl,
    unsubscribeIntentUrl: input.unsubscribeIntentUrl,
    ...layoutBrandProps(input),
    bodyHtml: `
      <p style="margin:0 0 12px;color:#115e59">${escapeHtml(greet)}</p>
      <div style="color:#115e59">${input.bodyHtml}</div>
      ${input.ctaUrl && input.ctaLabel ? ctaButton(input.ctaUrl, input.ctaLabel) : ""}
    `,
  });
  return { subject: input.subject, text, html, kind: "newsletter" };
}

/** Shared property card used across alert / digest emails. */
export type EmailPropertyCard = {
  mlsNumber: string;
  addressLine: string;
  city: string;
  priceLabel: string;
  listingUrl: string;
  metaLabel?: string | null;
  imageUrl?: string | null;
  bedsLabel?: string | null;
  bathsLabel?: string | null;
  sqftLabel?: string | null;
  /** Amber pill above the price (e.g. "New listing", "Price drop"). */
  badgeLabel?: string | null;
  /** Optional note under the price (plain text). */
  priceNote?: string | null;
  /** Extra bullets under specs (e.g. property updates). */
  detailLines?: string[];
  /** @deprecated use badgeLabel — kept for digest callers */
  isNew?: boolean;
};

export type DigestListingLine = EmailPropertyCard;

function cardSpecChip(label: string) {
  return `<td style="padding:0 14px 0 0;font-size:14px;line-height:1.3;color:#047857;white-space:nowrap">${escapeHtml(label)}</td>`;
}

export function renderEmailPropertyCard(listing: EmailPropertyCard) {
  const beds =
    listing.bedsLabel ??
    listing.metaLabel?.match(/([\d.+]+)\s*bed/i)?.[1] ??
    null;
  const baths =
    listing.bathsLabel ??
    listing.metaLabel?.match(/([\d.]+)\s*bath/i)?.[1] ??
    null;
  const sqft = listing.sqftLabel;
  const specs = [
    sqft ? cardSpecChip(sqft) : "",
    beds ? cardSpecChip(`${beds} bed`) : "",
    baths ? cardSpecChip(`${baths} bath`) : "",
  ]
    .filter(Boolean)
    .join("");

  const imageBlock = listing.imageUrl
    ? `<img src="${escapeAttr(listing.imageUrl)}" alt="${escapeAttr(listing.addressLine)}" width="220" height="176" style="display:block;width:220px;height:176px;object-fit:cover;border:0" />`
    : `<div style="width:220px;height:176px;background:${EMAIL_MINT_GRADIENT}"></div>`;

  const badgeText =
    listing.badgeLabel?.trim() ||
    (listing.isNew ? "New listing" : null);
  const badge = badgeText
    ? `<p style="margin:0 0 10px"><span style="display:inline-block;background:#f59e0b;color:#ffffff;font-size:11px;font-weight:800;letter-spacing:0.08em;text-transform:uppercase;padding:6px 11px;border-radius:999px;line-height:1">${escapeHtml(badgeText)}</span></p>`
    : "";

  const priceNote = listing.priceNote?.trim()
    ? `<p style="margin:8px 0 0;font-size:14px;font-weight:600;color:#b45309">${escapeHtml(listing.priceNote.trim())}</p>`
    : "";

  const details =
    listing.detailLines && listing.detailLines.length > 0
      ? `<ul style="margin:12px 0 0;padding-left:18px;color:#115e59;font-size:14px">
          ${listing.detailLines.map((line) => `<li style="margin:0 0 4px">${escapeHtml(line)}</li>`).join("")}
        </ul>`
      : "";

  return `
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:0 0 18px">
      <tr>
        <td align="center">
          <table role="presentation" width="580" cellpadding="0" cellspacing="0" style="width:580px;max-width:580px;background:#ffffff;border:1px solid #a7f3d0;border-radius:12px;overflow:hidden">
            <tr>
              <td>
                <a href="${escapeAttr(listing.listingUrl)}" style="text-decoration:none;color:#0f172a;display:block">
                  <table role="presentation" width="100%" cellpadding="0" cellspacing="0">
                    <tr>
                      <td width="220" valign="top" style="width:220px;line-height:0">
                        ${imageBlock}
                      </td>
                      <td valign="middle" style="padding:20px 22px;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',sans-serif">
                        ${badge}
                        <p style="margin:0;font-size:26px;line-height:1.15;font-weight:800;color:#064e3b;letter-spacing:-0.02em">${escapeHtml(listing.priceLabel)}</p>
                        ${priceNote}
                        <p style="margin:10px 0 0;font-size:17px;line-height:1.35;color:#115e59;font-weight:600">${escapeHtml(listing.addressLine)}</p>
                        <p style="margin:5px 0 0;font-size:15px;line-height:1.3;color:#047857">${escapeHtml(listing.city)}</p>
                        ${
                          specs
                            ? `<table role="presentation" cellpadding="0" cellspacing="0" style="margin:14px 0 0;width:100%"><tr><td style="padding-top:12px;border-top:1px solid #d1fae5"><table role="presentation" cellpadding="0" cellspacing="0"><tr>${specs}</tr></table></td></tr></table>`
                            : ""
                        }
                        ${details}
                        <p style="margin:14px 0 0;font-size:16px;font-weight:700;color:#059669">View home →</p>
                      </td>
                    </tr>
                  </table>
                </a>
              </td>
            </tr>
          </table>
        </td>
      </tr>
    </table>`;
}

export function renderSavedSearchDigestEmail(
  input: {
    name?: string | null;
    searchName: string;
    listings: DigestListingLine[];
    searchUrl: string;
    unsubscribeUrl?: string | null;
    preferencesManageUrl?: string | null;
    unsubscribeIntentUrl?: string | null;
  } & EmailBrandChrome &
    SavedSearchDigestPublishedTemplateInput,
): RenderedEmail {
  const count = input.listings.length;
  const greet = input.name?.trim() ? `Hi ${input.name.trim()},` : "Hi there,";
  const legacySubject =
    count === 1
      ? `New listing alert · ${input.listings[0]?.addressLine ?? input.searchName}`
      : `${count} new homes matching your search`;
  const legacyIntroHtml = `Here ${count === 1 ? "is a fresh match" : `are ${count} fresh matches`} for <strong style="color:#064e3b">${escapeHtml(input.searchName)}</strong>.`;
  const hasCustomIntro = Boolean(
    input.publishedSavedSearchDigestTemplate?.introText?.trim(),
  );
  const override = savedSearchDigestOverrideCopy(
    input.publishedSavedSearchDigestTemplate,
    {
      recipientName: input.name,
      tenantName: input.brandLabel,
      agentName: input.agentFromLabel,
      searchName: input.searchName,
      listingCount: count,
    },
    {
      subject: legacySubject,
      introHtml: legacyIntroHtml,
      introText: `New listings matched “${input.searchName}”:`,
      cta: "Browse all matching homes →",
    },
    input,
  );
  const subject = override.subject;
  const text = withBrandedPlainTextFooter(
    appendAgentSignatureText(
      [
        greet,
        "",
        override.introText,
        override.paragraphsText.trim(),
        ...input.listings.map(
          (l) =>
            `• ${l.addressLine}, ${l.city} · ${l.priceLabel}${l.metaLabel ? ` · ${l.metaLabel}` : ""} — ${l.listingUrl}`,
        ),
        "",
        `Browse all matches: ${input.searchUrl}`,
      ]
        .filter((line, i, arr) => !(line === "" && arr[i - 1] === ""))
        .join("\n"),
      input.agentSignatureText,
    ),
    input,
  );

  const cards = input.listings
    .map((l) =>
      renderEmailPropertyCard({
        ...l,
        badgeLabel: l.badgeLabel ?? (l.isNew ? "New listing" : null),
      }),
    )
    .join("");
  const introLine = hasCustomIntro
    ? `${escapeHtml(greet)} ${override.introHtml}`
    : `${escapeHtml(greet)} ${legacyIntroHtml}`;
  const previewNote =
    count > 0 || override.paragraphsHtml
      ? `<table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td align="center"><p style="margin:0 0 16px;max-width:580px;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',sans-serif;font-size:16px;line-height:1.45;color:#115e59;text-align:left">${count > 0 || hasCustomIntro ? introLine : ""}</p>${override.paragraphsHtml}</td></tr></table>`
      : "";

  const html = emailLayout({
    title: "New listings found!",
    subject,
    subtitle: hasCustomIntro
      ? override.introText
      : "We've found new homes that match your criteria—take a look.",
    preheader: `${count} new home${count === 1 ? "" : "s"} for ${input.searchName}`,
    preheaderBodyText: override.introText,
    unsubscribeUrl: input.unsubscribeUrl,
    preferencesManageUrl: input.preferencesManageUrl,
    unsubscribeIntentUrl: input.unsubscribeIntentUrl,
    ...override.brandProps,
    bodyHtml: appendAgentSignatureHtml(
      `
      ${previewNote}
      ${cards}
      ${ctaButton(input.searchUrl, override.cta)}
    `,
      input.agentSignatureHtml,
    ),
  });
  return { subject, text, html, kind: "saved_search_digest" };
}

export function renderNeighborhoodWeeklyEmail(
  input: {
    name?: string | null;
    homeLabel: string;
    radiusKm: number;
    newCount: number;
    soldCount: number;
    medianSoldLabel?: string | null;
    newListings: DigestListingLine[];
    soldListings: DigestListingLine[];
    ctaUrl: string;
    unsubscribeUrl?: string | null;
    preferencesManageUrl?: string | null;
    unsubscribeIntentUrl?: string | null;
  } & EmailBrandChrome &
    SellerNeighbourhoodDigestPublishedTemplateInput,
): RenderedEmail {
  const greet = input.name?.trim() ? `Hi ${input.name.trim()},` : "Hi there,";
  const hasCustomIntro = Boolean(
    input.publishedSellerNeighbourhoodDigestTemplate?.introText?.trim(),
  );
  const override = sellerNeighbourhoodDigestOverrideCopy(
    input.publishedSellerNeighbourhoodDigestTemplate,
    {
      recipientName: input.name,
      tenantName: input.brandLabel,
      agentName: input.agentFromLabel,
      homeLabel: input.homeLabel,
      newCount: input.newCount,
      soldCount: input.soldCount,
    },
    {
      subject: `Neighborhood weekly · ${input.homeLabel}`,
      introHtml: `Here’s what happened near <strong style="color:#064e3b">${escapeHtml(input.homeLabel)}</strong> over the past week (≈${input.radiusKm} km).`,
      introText: `This week near ${input.homeLabel} (≈${input.radiusKm} km):`,
      cta: "View seller tools",
    },
    input,
  );
  const subject = override.subject;
  const text = withBrandedPlainTextFooter(
    appendAgentSignatureText(
      [
        greet,
        "",
        override.introText,
        override.paragraphsText.trim(),
        `• ${input.newCount} new listing${input.newCount === 1 ? "" : "s"}`,
        `• ${input.soldCount} sold/leased`,
        input.medianSoldLabel ? `• Median sold ${input.medianSoldLabel}` : "",
        "",
        "New:",
        ...input.newListings.map(
          (l) => `• ${l.addressLine} · ${l.priceLabel} — ${l.listingUrl}`,
        ),
        "",
        "Sold / leased:",
        ...input.soldListings.map(
          (l) => `• ${l.addressLine} · ${l.priceLabel} — ${l.listingUrl}`,
        ),
        "",
        input.ctaUrl,
      ]
        .filter((line, i, arr) => !(line === "" && arr[i - 1] === ""))
        .filter(Boolean)
        .join("\n"),
      input.agentSignatureText,
    ),
    input,
  );

  const listBlock = (
    title: string,
    items: DigestListingLine[],
    badgeLabel: string,
  ) => {
    if (!items.length) {
      return `<p style="margin:0 0 12px;color:#047857;font-size:14px">No ${title.toLowerCase()} in this window.</p>`;
    }
    return `
      <p style="margin:20px 0 8px;font-size:12px;font-weight:800;color:#047857;text-transform:uppercase;letter-spacing:0.06em">${escapeHtml(title)}</p>
      ${items
        .map((l) =>
          renderEmailPropertyCard({
            ...l,
            badgeLabel: l.badgeLabel ?? badgeLabel,
          }),
        )
        .join("")}`;
  };

  const html = emailLayout({
    title: "Neighborhood weekly report",
    subject,
    subtitle: hasCustomIntro
      ? override.introText
      : `Here’s what happened near ${input.homeLabel} this week.`,
    preheader: `${input.newCount} new · ${input.soldCount} sold near ${input.homeLabel}`,
    preheaderBodyText: override.introText,
    unsubscribeUrl: input.unsubscribeUrl,
    preferencesManageUrl: input.preferencesManageUrl,
    unsubscribeIntentUrl: input.unsubscribeIntentUrl,
    ...override.brandProps,
    bodyHtml: appendAgentSignatureHtml(
      `
      <p style="margin:0 0 12px;color:#115e59">${escapeHtml(greet)}</p>
      <p style="margin:0 0 16px;color:#115e59">${override.introHtml}</p>
      ${override.paragraphsHtml}
      ${infoCard(`
        <p style="margin:0;font-size:16px;color:#064e3b"><strong>${input.newCount}</strong> new · <strong>${input.soldCount}</strong> sold/leased${input.medianSoldLabel ? ` · median sold <strong>${escapeHtml(input.medianSoldLabel)}</strong>` : ""}</p>
      `)}
      ${listBlock("New listings", input.newListings, "New listing")}
      ${listBlock("Sold & leased", input.soldListings, "Sold")}
      ${ctaButton(input.ctaUrl, override.cta)}
    `,
      input.agentSignatureHtml,
    ),
  });
  return { subject, text, html, kind: "neighborhood_weekly" };
}

/** Stage 5.12A — tenant-branded CMA ready email (client-facing). */
export function renderCmaEmail(
  input: {
    recipientName?: string | null;
    agentName: string;
    agentEmail?: string | null;
    agentPhone?: string | null;
    tenantDisplayName: string;
    tenantPrimaryColor?: string | null;
    subjectAddress: string;
    subjectCity: string;
    cmaUrl: string;
    recommendedListPrice?: number | null;
    /** Invitation link only. Omits prices, sold data, and workspace sales copy. */
    invitationOnly?: boolean;
    preferencesManageUrl?: string | null;
    unsubscribeIntentUrl?: string | null;
  } & EmailBrandChrome &
    CmaSharePublishedTemplateInput,
): RenderedEmail {
  const greet = input.recipientName?.trim()
    ? `Hi ${input.recipientName.trim()},`
    : "Hi there,";
  if (input.invitationOnly) {
    const agentName = input.agentName.trim() || "Your agent";
    const place = input.subjectAddress.trim() || "a property";
    const text = [
      greet,
      "",
      `${agentName} invited you to view a market analysis for ${place}.`,
      "Sign in with your own account and accept the current terms. This link expires in seven days.",
      input.cmaUrl,
    ].join("\n");
    const html = emailLayout({
      title: "A market analysis is ready",
      subject: "A market analysis is ready for you",
      subtitle: input.tenantDisplayName,
      preheader: "Sign in to view the report prepared for you.",
      bodyHtml: `<p>${escapeHtml(greet)}</p><p>${escapeHtml(agentName)} invited you to view a market analysis for ${escapeHtml(place)}.</p><p>Sign in with your own account. This invitation expires in seven days.</p><p><a href="${escapeAttr(input.cmaUrl)}">Open the secure report</a></p>`,
    });
    return {
      subject: "A market analysis is ready for you",
      text,
      html,
      kind: "cma_share",
    };
  }
  const brand =
    input.brandLabel?.trim() ||
    input.tenantDisplayName.trim() ||
    "your brokerage";
  const hasCustomIntro = Boolean(
    input.publishedCmaShareTemplate?.introText?.trim(),
  );
  const legacyIntroHtml = `I've prepared a Comparative Market Analysis for <strong style="color:#064e3b">${escapeHtml(input.subjectAddress)}</strong>${input.subjectCity ? `, ${escapeHtml(input.subjectCity)}` : ""} using recent comparable sales and current competition.`;
  const override = cmaShareOverrideCopy(
    input.publishedCmaShareTemplate,
    {
      recipientName: input.recipientName,
      tenantName: brand,
      agentName: input.agentName,
      subjectAddress: input.subjectAddress,
      subjectCity: input.subjectCity,
    },
    {
      subject: "Your Comparative Market Analysis is ready",
      introHtml: legacyIntroHtml,
      introText: `${input.agentName} at ${brand} prepared a Comparative Market Analysis for ${input.subjectAddress}, ${input.subjectCity}.`,
      cta: "View Your CMA",
    },
    input,
  );
  const accent =
    override.brandProps.brandPrimaryColor?.trim() ||
    input.brandPrimaryColor?.trim() ||
    input.tenantPrimaryColor?.trim() ||
    "#0F766E";
  const subject = override.subject;
  const priceLine =
    input.recommendedListPrice != null
      ? `Recommended list price: ${money(input.recommendedListPrice)}`
      : null;
  const hasBrandedLegalFooter = Boolean(
    normalizeTenantEmailFooterLegalText(input.footerNote) ||
      input.footerOfficePhone?.trim() ||
      input.footerOfficeStreet?.trim() ||
      input.footerOfficeLocality?.trim() ||
      input.footerSignatureHtml,
  );
  const cmaFooterNote =
    input.footerNote?.trim() ||
    (hasBrandedLegalFooter
      ? ""
      : `Prepared by ${input.agentName} · Powered by HouzzatPRO`);
  const text = withBrandedPlainTextFooter(
    appendAgentSignatureText(
      [
        greet,
        "",
        override.introText,
        override.paragraphsText.trim(),
        "It reviews recent comparable sales and current competition to help you understand how the property is positioned today.",
        priceLine ? `\n${priceLine}\n` : "",
        `View your CMA: ${input.cmaUrl}`,
        ...(input.agentSignatureText
          ? []
          : [
              "",
              input.agentName,
              input.agentPhone ? input.agentPhone : "",
              input.agentEmail ? input.agentEmail : "",
            ]),
        // Legacy powered-by only when branding OFF (no legal footerNote).
        ...(hasBrandedLegalFooter ? [] : ["", "Powered by HouzzatPRO"]),
      ]
        .filter((line, i, arr) => !(line === "" && arr[i - 1] === ""))
        .filter((line) => line !== "")
        .join("\n"),
      // Assigned-agent signature follows the in-body author lines when present.
      input.agentSignatureText,
    ),
    input,
  );

  const html = emailLayout({
    title: "Your market analysis is ready",
    subject,
    subtitle: hasCustomIntro
      ? override.introText
      : `${brand} · Comparative Market Analysis`,
    preheader: `CMA for ${input.subjectAddress}`,
    preheaderBodyText: override.introText,
    footerNote: cmaFooterNote,
    ...layoutBrandProps({
      ...input,
      brandLabel: brand,
      brandPrimaryColor: accent,
      footerNote: cmaFooterNote,
    }),
    bodyHtml: appendAgentSignatureHtml(`
      <p style="margin:0 0 12px;color:#115e59">${escapeHtml(greet)}</p>
      <p style="margin:0 0 12px;color:#115e59">${override.introHtml}</p>
      ${override.paragraphsHtml}
      ${infoCard(`
        <p style="margin:0 0 6px;font-size:12px;letter-spacing:0.08em;text-transform:uppercase;color:#047857;font-weight:700">${escapeHtml(brand)}</p>
        <p style="margin:0;font-size:17px;color:#064e3b;font-weight:700">${escapeHtml(input.subjectAddress)}</p>
        ${priceLine ? `<p style="margin:10px 0 0;color:#115e59">${escapeHtml(priceLine)}</p>` : ""}
      `)}
      <p style="margin:16px 0 0;color:#115e59">This is a market analysis for discussion — not a formal appraisal.</p>
      <p style="margin:22px 0 8px;text-align:center">
        <a href="${escapeAttr(input.cmaUrl)}" style="display:inline-block;background:${escapeAttr(accent)};color:#ffffff;text-decoration:none;font-weight:700;font-size:14px;line-height:1.2;padding:12px 22px;border-radius:999px;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',sans-serif">${escapeHtml(override.cta)}</a>
      </p>
      ${
        input.agentSignatureHtml
          ? ""
          : `<p style="margin:20px 0 0;color:#115e59">
        <strong style="color:#064e3b">${escapeHtml(input.agentName)}</strong><br/>
        ${input.agentPhone ? `${escapeHtml(input.agentPhone)}<br/>` : ""}
        ${input.agentEmail ? escapeHtml(input.agentEmail) : ""}
      </p>`
      }
    `, input.agentSignatureHtml),
    preferencesManageUrl: input.preferencesManageUrl,
    unsubscribeIntentUrl: input.unsubscribeIntentUrl,
  });
  return { subject, text, html, kind: "cma_share" };
}
