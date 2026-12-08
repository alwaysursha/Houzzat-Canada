/**
 * Phase 1 / 3B — tenant-aware chrome for existing customer-facing emails.
 *
 * Global: TENANT_EMAIL_BRANDING=on (default off).
 * Allowlist: TENANT_EMAIL_BRANDING_WORKSPACE_IDS (comma/whitespace-separated).
 *
 * When global off: resolveTenantEmailBrand returns null, except the HIGH OCTANE
 * workspace, which still resolves so its royal presentation can apply.
 * When global on: only allowlisted workspace IDs resolve (unset/empty allowlist → none).
 * Brand is always loaded for the recipient workspace only — never another tenant.
 *
 * From is overridden only when custom sending is verified and enabled for this workspace.
 *
 * Phase 3B — premium personal agent signature (User.image + ACTIVE membership)
 * via Phase 3A photo resolver. Title comes from AgentProfile.designation.
 * The workspace public-site title is used only for that registered agent.
 *
 * Phase 3D.4.2 — prefer verified AgentEmailHeadshot thumbnail when association
 * matches current User.image; otherwise sanitized canonical User.image.
 *
 * HIGH OCTANE (slug high-octane-real-estate) may resolve even when the global
 * flag is off, and only to attach presentation: "high-octane". Its From stays
 * on the Houzzat stream until custom sending is verified and enabled.
 * Customer verification (`renderVerifyEmail`), welcome (`renderWelcomeEmail`),
 * and password reset (`password-reset-email`) do not call this resolver.
 * HouzzatPRO platform administration / Book Demo / offer emails stay
 * platform-branded and must not consume this resolver.
 */

import { HIGH_OCTANE_STAGING_WORKSPACE_SLUG } from "@/lib/tenancy/templates/high-octane-staging-slug";
import { prestigeWebsiteLogo } from "@/lib/tenancy/templates/prestige-workspace-content";
import type {
  WorkspaceBranding,
  WorkspaceEmailIdentity,
} from "@prisma/client";
import { SITE_URL } from "@/lib/constants";
import { enabledCustomFromHeader } from "@/lib/email/custom-sending-policy";
import {
  brandedFooterPlainText,
  extractRenderedOfficeContact,
  footerContactColor,
} from "@/lib/email/footer-presentation";
import { escapeAttr, escapeHtml } from "@/lib/email/layout";
import {
  buildTelHref,
  formatAgentCellDisplay,
} from "@/lib/email/phone-display";
import { isWorkspaceIdAllowlisted } from "@/lib/email/workspace-id-allowlist";
import { prisma } from "@/lib/prisma";
import { verifiedActiveMembership } from "@/lib/tenancy/agent-photo";
import {
  resolveVerifiedAgentEmailSignaturePhoto,
  type AgentEmailHeadshotAssociationView,
} from "@/lib/tenancy/branding-assets/email-headshot-resolve";
import { resolveCanonicalPublicOrigin } from "@/lib/tenancy/canonical-public-origin";
import { buildNeutralTenantBrand } from "@/lib/tenancy/neutral-tenant-brand";
import { workspaceBrandingRowToBrand } from "@/lib/tenancy/resolve-workspace-brand";

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const SIGNATURE_MARKER = 'data-houzzat-agent-signature="1"';
const SIGNATURE_PHOTO_PX = 80;

/** Contact values printed in one signature, including the one professional title. */
export type SignatureContactShown = {
  name: string | null;
  title: string | null;
  phone: string | null;
  email: string | null;
  brokerage: string | null;
};

export type TenantEmailAgentIdentity = {
  userId: string;
  name: string;
  /** Saved address. Rendered in the signature when valid, and used as Reply-To when branding is on. */
  email: string | null;
  phone: string | null;
  /** Canonical User.image; sanitized via Phase 3A PERSONAL resolver. */
  image?: string | null;
  /** Persisted professional title. Null when the profile has none. */
  designation?: string | null;
};

export type TenantEmailBrand = {
  workspaceId: string;
  displayName: string;
  logoUrl: string | null;
  primaryColor: string;
  websiteUrl: string;
  contactEmail: string | null;
  contactPhone: string | null;
  /** Safe Reply-To only. Never used as the authenticated From. */
  replyTo: string | null;
  /** Set only when this workspace's sending domain is verified and enabled. */
  fromOverride: string | null;
  agent: TenantEmailAgentIdentity | null;
  signatureHtml: string;
  signatureText: string;
  /**
   * Name, phone, email, and brokerage actually printed in the signature.
   * Used only to skip those same lines in the rendered legal footer.
   */
  signatureContact: SignatureContactShown;
  /** Saved brokerage office phone. Rendered separately from the agent cell. */
  brokeragePhone: string | null;
  /** Saved brokerage address. Rendered separately from the legal footer. */
  brokerageAddress: string | null;
  /**
   * Resolved circular headshot / canonical photo URL for the layout footer.
   * Null when no verified photo is available (company signature / missing image).
   */
  signaturePhotoUrl: string | null;
  footerNote: string;
  poweredByHouzzatPro: boolean;
  /** Royal shell for the HIGH OCTANE workspace only. Other tenants omit this. */
  presentation?: "high-octane" | null;
};

/** Optional fields spread into email template renderers / emailLayout. */
export type EmailBrandChrome = {
  brandLabel?: string | null;
  brandLogoUrl?: string | null;
  brandPrimaryColor?: string | null;
  brandWebsiteUrl?: string | null;
  footerNote?: string | null;
  /** Circular agent headshot shown beside the legal footer (not in the body). */
  footerAgentPhotoUrl?: string | null;
  /** Alt text for footerAgentPhotoUrl. */
  footerAgentPhotoAlt?: string | null;
  /**
   * The one agent signature. Layout renders it in the footer.
   * Production chrome leaves agentSignatureHtml unset so the body does not repeat it.
   */
  footerSignatureHtml?: string | null;
  /**
   * Legacy body signature injection. Production chrome leaves this unset.
   */
  agentSignatureHtml?: string | null;
  /** Plain-text form of the same signature, appended once after the body. */
  agentSignatureText?: string | null;
  /** Subtitle helper e.g. agent message "from your X agent". */
  agentFromLabel?: string | null;
  /** HIGH OCTANE royal shell. Omit for every other tenant. */
  presentation?: "high-octane" | null;
  /** Formatted office telephone. Omitted when the workspace has none. */
  footerOfficePhone?: string | null;
  /** Street line of the office address. */
  footerOfficeStreet?: string | null;
  /** City, province, and postal code, aligned under the street. */
  footerOfficeLocality?: string | null;
};

export type TenantEmailBrandResolveInput = {
  workspaceId: string;
  /** Prefer this agent when they are a member of the same workspace. */
  preferredAgentUserId?: string | null;
  leadId?: string | null;
  customerId?: string | null;
};

export type TenantEmailProfessionalIdentity = {
  brokerageRegisteredName: string | null;
  agentRegisteredName?: string | null;
  agentDesignation?: string | null;
  agentCellPhone?: string | null;
  brokeragePhone?: string | null;
  brokerageAddress?: string | null;
};

export type TenantEmailBrandDeps = {
  loadBranding: (workspaceId: string) => Promise<WorkspaceBranding | null>;
  loadEmailIdentity: (
    workspaceId: string,
  ) => Promise<WorkspaceEmailIdentity | null>;
  loadProfessionalIdentity: (
    workspaceId: string,
  ) => Promise<TenantEmailProfessionalIdentity | null>;
  loadAgentInWorkspace: (
    workspaceId: string,
    userId: string,
  ) => Promise<TenantEmailAgentIdentity | null>;
  loadAssignedAgentForLead: (
    workspaceId: string,
    leadId: string,
  ) => Promise<TenantEmailAgentIdentity | null>;
  loadAssignedAgentForCustomer: (
    workspaceId: string,
    customerId: string,
  ) => Promise<TenantEmailAgentIdentity | null>;
  /**
   * Phase 3D.4.2 — read-only association lookup (workspaceId + userId).
   * Never invents a thumbnail URL without a persisted row.
   */
  loadAgentEmailHeadshotAssociation: (
    workspaceId: string,
    userId: string,
  ) => Promise<AgentEmailHeadshotAssociationView | null>;
  resolveWebsiteUrl: (workspaceId: string) => Promise<string>;
  /**
   * Optional. When omitted, the HIGH OCTANE presentation bypass does not run
   * and flag-off behavior stays exactly as before.
   */
  loadWorkspaceSlug?: (workspaceId: string) => Promise<string | null>;
};

/** Global feature flag — default OFF. Set TENANT_EMAIL_BRANDING=on to activate. */
export function isTenantEmailBrandingEnabled(
  env: NodeJS.ProcessEnv = process.env,
): boolean {
  return env.TENANT_EMAIL_BRANDING?.trim().toLowerCase() === "on";
}

/**
 * Workspace-scoped branding activation.
 * Global OFF, empty allowlist, malformed ID, or non-listed workspace → false.
 */
export function isTenantEmailBrandingEnabledForWorkspace(
  workspaceId: string | null | undefined,
  env: NodeJS.ProcessEnv = process.env,
): boolean {
  if (!isTenantEmailBrandingEnabled(env)) return false;
  return isWorkspaceIdAllowlisted(
    workspaceId,
    env.TENANT_EMAIL_BRANDING_WORKSPACE_IDS,
  );
}

export function isValidReplyToEmail(value: string | null | undefined): boolean {
  const email = value?.trim() ?? "";
  return EMAIL_RE.test(email);
}

export function absoluteEmailAssetUrl(
  url: string | null | undefined,
  origin: string,
): string | null {
  const raw = url?.trim();
  if (!raw) return null;
  if (/^https?:\/\//i.test(raw)) return raw;
  if (raw.startsWith("//")) return `https:${raw}`;
  if (raw.startsWith("/")) {
    return `${origin.replace(/\/$/, "")}${raw}`;
  }
  return raw;
}

function fallbackWebsiteHost(): string {
  try {
    const host = new URL(SITE_URL).hostname;
    if (host && host !== "app.houzzatpro.com") return host;
  } catch {
    /* ignore */
  }
  return "houzzat.com";
}

function pickReplyTo(options: {
  agentEmail: string | null;
  identityReplyTo: string | null;
  identityContact: string | null;
  brandContact: string | null;
}): string | null {
  const candidates = [
    options.agentEmail,
    options.identityReplyTo,
    options.identityContact,
    options.brandContact,
  ];
  for (const candidate of candidates) {
    if (isValidReplyToEmail(candidate)) return candidate!.trim();
  }
  return null;
}

export { buildTelHref } from "@/lib/email/phone-display";

type AgentUserRowForEmail = {
  id: string;
  name: string | null;
  email: string | null;
  phone: string | null;
  image: string | null;
  agentProfile: { phone: string | null; active: boolean; designation: string | null } | null;
};

/** ACTIVE membership alone is insufficient — AgentProfile must be active. */
function isEligibleAgentProfile(
  agentProfile: { active: boolean } | null | undefined,
): boolean {
  return agentProfile?.active === true;
}

function mapUserToAgentIdentity(
  user: AgentUserRowForEmail,
): TenantEmailAgentIdentity {
  return {
    userId: user.id,
    name: user.name?.trim() || user.email || "Your agent",
    email: user.email,
    phone: user.phone?.trim() || user.agentProfile?.phone?.trim() || null,
    image: user.image ?? null,
    designation: user.agentProfile?.designation?.trim() || null,
  };
}

/**
 * The public-site title and cell live on the workspace, not on every agent.
 * Use them only for the registered owner or primary agent, and only to fill
 * blanks. Never copy them onto another member and never invent a title.
 */
export function applyRegisteredAgentContact(
  agent: TenantEmailAgentIdentity,
  input: {
    role: string;
    primaryAgentId: string | null;
    professional: {
      agentDesignation: string | null;
      agentCellPhone: string | null;
    } | null;
  },
): TenantEmailAgentIdentity {
  const registered =
    input.role === "OWNER" || input.primaryAgentId === agent.userId;
  if (!registered || !input.professional) return agent;
  const title = input.professional.agentDesignation?.trim() || null;
  const cell = input.professional.agentCellPhone?.trim() || null;
  return {
    ...agent,
    designation: agent.designation?.trim() || title,
    phone: agent.phone?.trim() || cell,
  };
}

async function fillRegisteredAgentContact(
  workspaceId: string,
  userId: string,
  role: string,
  agent: TenantEmailAgentIdentity,
): Promise<TenantEmailAgentIdentity> {
  if (userId !== agent.userId) return agent;
  const workspace = await prisma.workspace.findUnique({
    where: { id: workspaceId },
    select: {
      primaryAgentId: true,
      professionalIdentity: {
        select: { agentDesignation: true, agentCellPhone: true },
      },
    },
  });
  return applyRegisteredAgentContact(agent, {
    role,
    primaryAgentId: workspace?.primaryAgentId ?? null,
    professional: workspace?.professionalIdentity ?? null,
  });
}

const agentUserSelect = {
  id: true,
  name: true,
  email: true,
  phone: true,
  image: true,
  agentProfile: { select: { phone: true, active: true, designation: true } },
} as const;

/**
 * Premium personal signature (two-column table) or company-level fallback.
 * Agent email is included only when that agent has a saved address.
 * Never uses an unassigned owner as the personal signature.
 */
export function buildAgentEmailSignature(input: {
  workspaceId: string;
  agent: TenantEmailAgentIdentity | null;
  displayName: string;
  contactPhone: string | null;
  senderDisplayName: string | null;
  brokerageRegisteredName: string | null;
  /** Tenant fallback title when no assigned agent is present. */
  fallbackTitle?: string | null;
  primaryColor: string;
  /** Dark footer (HIGH OCTANE) needs light type. Other tenants stay on the mint footer. */
  surface?: "light" | "dark";
  /** Optional persisted email-headshot association for this agent (read-only). */
  emailHeadshotAssociation?: AgentEmailHeadshotAssociationView | null;
}): {
  html: string;
  text: string;
  photoUrl: string | null;
  shown: SignatureContactShown;
} {
  const brokerage = input.brokerageRegisteredName?.trim() || null;
  const dark = input.surface === "dark";
  const ink = footerContactColor(input.primaryColor, dark ? "dark" : "light");

  if (input.agent) {
    const membership = verifiedActiveMembership(
      {
        workspaceId: input.workspaceId,
        userId: input.agent.userId,
        status: "ACTIVE",
      },
      {
        workspaceId: input.workspaceId,
        userId: input.agent.userId,
      },
    );
    const photo = resolveVerifiedAgentEmailSignaturePhoto({
      workspaceId: input.workspaceId,
      userId: input.agent.userId,
      userImage: input.agent.image ?? null,
      membership,
      association: input.emailHeadshotAssociation ?? null,
    });

    const name = input.agent.name.trim() || "Your agent";
    const designation = input.agent.designation?.trim() || null;
    const phoneRaw = input.agent.phone?.trim() || null;
    const phoneDisplay = formatAgentCellDisplay(phoneRaw);
    const tel = buildTelHref(phoneRaw);
    const email = isValidReplyToEmail(input.agent.email) ? input.agent.email!.trim() : null;

    const textLines = [name, designation, phoneDisplay, email, brokerage].filter(
      (line): line is string => Boolean(line),
    );

    // Verified thumbs are pre-cropped circular PNGs. Legacy originals keep the
    // existing CSS circular crop + object-position framing adjustment.
    const photoStyle =
      photo?.kind === "email-headshot"
        ? `display:block;width:${SIGNATURE_PHOTO_PX}px;height:${SIGNATURE_PHOTO_PX}px;border-radius:50%;border:0`
        : `display:block;width:${SIGNATURE_PHOTO_PX}px;height:${SIGNATURE_PHOTO_PX}px;border-radius:50%;border:0;object-fit:cover;object-position:center 30%`;

    const photoCell = photo
      ? `<td width="${SIGNATURE_PHOTO_PX + 12}" valign="top" style="width:${SIGNATURE_PHOTO_PX + 12}px;padding:0 12px 0 0;vertical-align:top">
            <img src="${escapeAttr(photo.url)}" width="${SIGNATURE_PHOTO_PX}" height="${SIGNATURE_PHOTO_PX}" alt="${escapeAttr(`Photo of ${name}`)}" style="${photoStyle}" />
          </td>`
      : "";

    const designationHtml = designation
      ? `<div style="margin:2px 0 0;font-size:13px;line-height:1.35;color:${ink};text-decoration:none;">${footerInkText(designation, ink)}</div>`
      : "";

    const phoneHtml = phoneDisplay ? footerContactLine(phoneDisplay, ink, tel) : "";
    const emailHtml = email
      ? footerContactLine(email, ink, `mailto:${email}`)
      : "";
    const brokerageHtml = brokerage
      ? footerContactLine(brokerage, ink, null)
      : "";

    const html = `<table ${SIGNATURE_MARKER} role="presentation" cellpadding="0" cellspacing="0" border="0" style="border-collapse:collapse;mso-table-lspace:0pt;mso-table-rspace:0pt">
      <tr>
        ${photoCell}
        <td valign="top" style="padding:0;vertical-align:top;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Arial,sans-serif">
          <div style="margin:0;font-size:16px;line-height:1.3;font-weight:700;color:${ink};text-decoration:none;">${footerInkText(name, ink)}</div>
          ${designationHtml}
          ${phoneHtml}
          ${emailHtml}
          ${brokerageHtml}
        </td>
      </tr>
    </table>`;

    return {
      html,
      text: textLines.join("\n"),
      photoUrl: photo?.url ?? null,
      shown: {
        name,
        title: designation,
        phone: phoneDisplay,
        email,
        brokerage,
      },
    };
  }

  // Company-level signature — no personal headshot, no agent email.
  const companyName =
    input.senderDisplayName?.trim() ||
    input.displayName.trim() ||
    "Your team";
  const fallbackTitle = input.fallbackTitle?.trim() || null;
  const phoneRaw = input.contactPhone?.trim() || null;
  const phoneDisplay = formatAgentCellDisplay(phoneRaw);
  const tel = buildTelHref(phoneRaw);
  const showBrokerage =
    brokerage &&
    brokerage.toLowerCase() !== companyName.toLowerCase()
      ? brokerage
      : null;

  const textLines = [companyName, fallbackTitle, phoneDisplay, showBrokerage].filter(
    (line): line is string => Boolean(line),
  );

  const phoneHtml = phoneDisplay ? footerContactLine(phoneDisplay, ink, tel) : "";
  const brokerageHtml = showBrokerage
    ? footerContactLine(showBrokerage, ink, null)
    : "";

  const html = `<table ${SIGNATURE_MARKER} role="presentation" cellpadding="0" cellspacing="0" border="0" style="border-collapse:collapse;mso-table-lspace:0pt;mso-table-rspace:0pt">
    <tr>
      <td valign="top" style="padding:0;vertical-align:top;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Arial,sans-serif">
        <div style="margin:0;font-size:16px;line-height:1.3;font-weight:700;color:${ink};text-decoration:none;">${footerInkText(companyName, ink)}</div>
        ${fallbackTitle ? `<div style="margin:2px 0 0;font-size:13px;line-height:1.35;color:${ink};text-decoration:none;">${footerInkText(fallbackTitle, ink)}</div>` : ""}
        ${phoneHtml}
        ${brokerageHtml}
      </td>
    </tr>
  </table>`;

  return {
    html,
    text: textLines.join("\n"),
    photoUrl: null,
    shown: {
      name: companyName,
      title: fallbackTitle,
      phone: phoneDisplay,
      email: null,
      brokerage: showBrokerage,
    },
  };
}

function footerInkText(value: string, color: string): string {
  const ink = escapeAttr(color);
  return `<font color="${ink}" style="color:${ink};text-decoration:none;">${escapeHtml(value)}</font>`;
}

function footerContactLine(
  value: string,
  color: string,
  href: string | null,
): string {
  const ink = escapeAttr(color);
  const text = footerInkText(value, color);
  if (!href) {
    return `<div style="margin:6px 0 0;font-size:13px;line-height:1.4;color:${ink};text-decoration:none;">${text}</div>`;
  }
  return `<div style="margin:6px 0 0;font-size:13px;line-height:1.4;"><a href="${escapeAttr(href)}" style="color:${ink};text-decoration:none;">${text}</a></div>`;
}

const SIGNATURE_CONTACT_LABEL =
  /^(?:direct|cell|mobile|phone|tel|telephone|email|e-mail|brokerage|agent|name|contact|call|text|office|fax|title|designation)\s*[:.\-–—]?\s+/i;

function collapseContactLine(value: string): string {
  return value.replace(/\s+/g, " ").trim().toLowerCase();
}

function lineWithoutContactLabel(line: string): string {
  return line.replace(SIGNATURE_CONTACT_LABEL, "").trim();
}

function sameExactContactLine(
  line: string,
  value: string | null,
  minimumLength: number,
): boolean {
  const target = value?.trim() ?? "";
  if (target.length < minimumLength) return false;
  const normalizedTarget = collapseContactLine(target).replace(/[.,]+$/g, "");
  const candidates = [line, lineWithoutContactLabel(line)].map((candidate) =>
    collapseContactLine(candidate).replace(/[.,]+$/g, ""),
  );
  return candidates.some((candidate) => candidate === normalizedTarget);
}

function sameDisplayedPhoneLine(line: string, phone: string | null): boolean {
  const shown = (phone ?? "").replace(/\D/g, "");
  if (shown.length < 10) return false;
  const shownKey = shown.slice(-10);
  const runs = line.match(/\d[\d\s().+-]{6,}\d/g) ?? [];
  if (runs.length !== 1) return false;
  const lineDigits = runs[0].replace(/\D/g, "");
  if (lineDigits.length < 10 || lineDigits.slice(-10) !== shownKey) return false;
  const words = line
    .replace(runs[0], " ")
    .toLowerCase()
    .replace(/[^a-z]+/g, " ")
    .trim();
  if (!words) return true;
  const allowed = new Set([
    "direct",
    "cell",
    "mobile",
    "phone",
    "tel",
    "telephone",
    "email",
    "contact",
    "call",
    "text",
    "office",
    "fax",
  ]);
  return words.split(" ").every((word) => allowed.has(word));
}

/**
 * Render-only. Drops a legal-footer line when the whole line is the name,
 * title, phone, email, or brokerage already printed in the signature.
 * Longer notices that merely mention those words stay intact.
 * Returns "" when every line was a duplicate so the renderer can omit the block.
 * Returns null when there was no footer text to begin with.
 */
export function omitDisplayedSignatureContactFromLegalFooter(
  footerText: string | null | undefined,
  shown: SignatureContactShown,
): string | null {
  const normalized = normalizeTenantEmailFooterLegalText(footerText);
  if (!normalized) return null;
  const kept = normalized.split("\n").filter(
    (line) =>
      !sameExactContactLine(line, shown.name, 2) &&
      !sameExactContactLine(line, shown.title, 2) &&
      !sameExactContactLine(line, shown.email, 3) &&
      !sameExactContactLine(line, shown.brokerage, 3) &&
      !sameDisplayedPhoneLine(line, shown.phone),
  );
  return kept.join("\n");
}

/**
 * Map assembled brand → renderer chrome.
 * The signature is rendered once, inside the layout footer. The body does not
 * receive a second copy. Stored footer text is not rewritten; only the
 * rendered note omits contact lines the signature already shows.
 */
export function toEmailBrandChrome(brand: TenantEmailBrand): EmailBrandChrome {
  const agentName = brand.agent?.name?.trim();
  const renderedFooter = omitDisplayedSignatureContactFromLegalFooter(
    brand.footerNote,
    brand.signatureContact,
  );
  const office = extractRenderedOfficeContact({
    footerText: renderedFooter,
    brokeragePhone: brand.brokeragePhone,
    brokerageAddress: brand.brokerageAddress,
    agentPhone: brand.signatureContact.phone,
  });
  return {
    brandLabel: brand.displayName,
    brandLogoUrl: brand.logoUrl,
    brandPrimaryColor: brand.primaryColor,
    brandWebsiteUrl: brand.websiteUrl,
    footerNote:
      office.remainder === null
        ? (renderedFooter ?? brand.footerNote)
        : office.remainder,
    footerOfficePhone: office.phone,
    footerOfficeStreet: office.street,
    footerOfficeLocality: office.locality,
    footerSignatureHtml: brand.signatureHtml,
    agentSignatureText: brand.signatureText,
    agentFromLabel: agentName || brand.displayName,
    presentation: brand.presentation ?? null,
  };
}

/** Plain-text footer: formatted office lines, then any remaining legal notice. */
export function appendBrandedEmailFooterText(
  bodyText: string,
  chrome?: Parameters<typeof brandedFooterPlainText>[0],
): string {
  const footer = brandedFooterPlainText(chrome);
  if (!footer) return bodyText;
  const base = bodyText.replace(/\s+$/u, "");
  if (!base) return footer;
  if (base === footer || base.endsWith(`\n\n${footer}`) || base.endsWith(`\n${footer}`)) {
    return base;
  }
  return `${base}\n\n${footer}`;
}

/**
 * Normalize WorkspaceBranding.footerLegalText for email chrome.
 * Keeps every non-empty line in order; never truncates to the first line.
 * Returns null when empty so tagline / powered-by fallbacks still apply.
 */
export function normalizeTenantEmailFooterLegalText(
  footerLegalText: string | null | undefined,
): string | null {
  if (footerLegalText == null) return null;
  const lines = footerLegalText
    .replace(/\r\n/g, "\n")
    .replace(/\r/g, "\n")
    .split("\n")
    .map((line) => line.trim())
    .filter((line) => line.length > 0);
  if (lines.length === 0) return null;
  return lines.join("\n");
}

/**
 * Append layout footer copy to a plain-text email body (after signature).
 * Footer remains separate from the agent signature block.
 */
export function appendEmailFooterText(
  bodyText: string,
  footerNote?: string | null,
): string {
  const footer = normalizeTenantEmailFooterLegalText(footerNote);
  if (!footer) return bodyText;
  const base = bodyText.replace(/\s+$/u, "");
  if (!base) return footer;
  // Idempotent — avoid duplicating an already-appended legal footer block.
  if (base === footer || base.endsWith(`\n\n${footer}`) || base.endsWith(`\n${footer}`)) {
    return base;
  }
  return `${base}\n\n${footer}`;
}

export function appendAgentSignatureHtml(
  bodyHtml: string,
  signatureHtml?: string | null,
): string {
  const sig = signatureHtml?.trim();
  if (!sig) return bodyHtml;
  // Idempotent — composition paths may already have appended a signature.
  if (
    bodyHtml.includes(SIGNATURE_MARKER) ||
    (sig.includes(SIGNATURE_MARKER) && bodyHtml.includes(sig))
  ) {
    return bodyHtml;
  }
  return `${bodyHtml}
      <div style="margin:24px 0 0;padding-top:16px;border-top:1px solid #a7f3d0;font-size:13px;line-height:1.5;color:#115e59">
        ${sig}
      </div>`;
}

export function appendAgentSignatureText(
  text: string,
  signatureText?: string | null,
): string {
  const sig = signatureText?.trim();
  if (!sig) return text;
  const delimiter = "\n\n--\n";
  if (text.includes(`${delimiter}${sig}`) || text.endsWith(`\n--\n${sig}`)) {
    return text;
  }
  return `${text}${delimiter}${sig}`;
}

export function createDefaultTenantEmailBrandDeps(): TenantEmailBrandDeps {
  return {
    loadBranding: (workspaceId) =>
      prisma.workspaceBranding.findUnique({ where: { workspaceId } }),
    loadEmailIdentity: (workspaceId) =>
      prisma.workspaceEmailIdentity.findUnique({ where: { workspaceId } }),
    loadProfessionalIdentity: async (workspaceId) => {
      const row = await prisma.workspaceProfessionalIdentity.findUnique({
        where: { workspaceId },
        select: {
          brokerageRegisteredName: true,
          agentRegisteredName: true,
          agentDesignation: true,
          agentCellPhone: true,
          brokeragePhone: true,
          brokerageAddress: true,
        },
      });
      if (!row) return null;
      return row;
    },
    loadAgentInWorkspace: async (workspaceId, userId) => {
      const member = await prisma.workspaceMember.findUnique({
        where: {
          workspaceId_userId: { workspaceId, userId },
        },
        select: {
          status: true,
          role: true,
          user: { select: agentUserSelect },
        },
      });
      if (!member?.user || member.status !== "ACTIVE") return null;
      if (!isEligibleAgentProfile(member.user.agentProfile)) return null;
      return fillRegisteredAgentContact(
        workspaceId,
        userId,
        member.role,
        mapUserToAgentIdentity(member.user),
      );
    },
    loadAssignedAgentForLead: async (workspaceId, leadId) => {
      const lead = await prisma.lead.findFirst({
        where: { id: leadId, workspaceId },
        select: {
          assignedAgentId: true,
          assignedAgent: { select: agentUserSelect },
        },
      });
      if (!lead?.assignedAgentId || !lead.assignedAgent) return null;
      // Confirm ACTIVE membership so we never surface an agent from another tenant.
      const member = await prisma.workspaceMember.findUnique({
        where: {
          workspaceId_userId: {
            workspaceId,
            userId: lead.assignedAgentId,
          },
        },
        select: { userId: true, status: true, role: true },
      });
      if (!member || member.status !== "ACTIVE") return null;
      if (!isEligibleAgentProfile(lead.assignedAgent.agentProfile)) return null;
      return fillRegisteredAgentContact(
        workspaceId,
        lead.assignedAgentId,
        member.role,
        mapUserToAgentIdentity(lead.assignedAgent),
      );
    },
    loadAssignedAgentForCustomer: async (workspaceId, customerId) => {
      const lead = await prisma.lead.findFirst({
        where: {
          workspaceId,
          customerId,
          assignedAgentId: { not: null },
        },
        orderBy: { updatedAt: "desc" },
        select: {
          assignedAgentId: true,
          assignedAgent: { select: agentUserSelect },
        },
      });
      if (!lead?.assignedAgentId || !lead.assignedAgent) return null;
      const member = await prisma.workspaceMember.findUnique({
        where: {
          workspaceId_userId: {
            workspaceId,
            userId: lead.assignedAgentId,
          },
        },
        select: { userId: true, status: true, role: true },
      });
      if (!member || member.status !== "ACTIVE") return null;
      if (!isEligibleAgentProfile(lead.assignedAgent.agentProfile)) return null;
      return fillRegisteredAgentContact(
        workspaceId,
        lead.assignedAgentId,
        member.role,
        mapUserToAgentIdentity(lead.assignedAgent),
      );
    },
    loadAgentEmailHeadshotAssociation: async (workspaceId, userId) => {
      const row = await prisma.agentEmailHeadshot.findUnique({
        where: {
          workspaceId_userId: { workspaceId, userId },
        },
        select: {
          workspaceId: true,
          userId: true,
          sourceUniqueId: true,
          emailHeadshotObjectKey: true,
        },
      });
      return row;
    },
    resolveWebsiteUrl: (workspaceId) =>
      resolveCanonicalPublicOrigin(workspaceId, fallbackWebsiteHost()),
    loadWorkspaceSlug: async (workspaceId) => {
      const row = await prisma.workspace.findUnique({
        where: { id: workspaceId },
        select: { slug: true },
      });
      return row?.slug ?? null;
    },
  };
}

/**
 * Pure assembly used by tests and the DB-backed resolver.
 * Always scoped to the provided workspaceId — never reads another tenant.
 */
export function assembleTenantEmailBrand(input: {
  workspaceId: string;
  branding: WorkspaceBranding | null;
  identity: WorkspaceEmailIdentity | null;
  agent: TenantEmailAgentIdentity | null;
  websiteUrl: string;
  brokerageRegisteredName?: string | null;
  brokeragePhone?: string | null;
  brokerageAddress?: string | null;
  fallbackTitle?: string | null;
  fallbackName?: string | null;
  fallbackPhone?: string | null;
  emailHeadshotAssociation?: AgentEmailHeadshotAssociationView | null;
  workspaceSlug?: string | null;
}): TenantEmailBrand {
  const mapped = input.branding
    ? workspaceBrandingRowToBrand(input.workspaceId, input.branding)
    : buildNeutralTenantBrand(input.workspaceId);

  const websiteUrl = input.websiteUrl.replace(/\/$/, "");
  const designLogo = input.workspaceSlug
    ? prestigeWebsiteLogo(input.workspaceId, input.workspaceSlug)
    : null;
  const contactEmail =
    input.identity?.contactEmail?.trim() ||
    mapped.contact.email?.trim() ||
    null;
  const contactPhone = mapped.contact.phone?.trim() || null;
  const replyTo = pickReplyTo({
    agentEmail: input.agent?.email ?? null,
    identityReplyTo: input.identity?.replyToEmail ?? null,
    identityContact: input.identity?.contactEmail ?? null,
    brandContact: mapped.contact.email ?? null,
  });

  const signature = buildAgentEmailSignature({
    workspaceId: input.workspaceId,
    agent: input.agent,
    displayName: mapped.displayName,
    contactPhone: input.agent ? contactPhone : input.fallbackPhone?.trim() || contactPhone,
    senderDisplayName: input.agent
      ? input.identity?.senderDisplayName ?? null
      : input.fallbackName?.trim() || input.identity?.senderDisplayName || null,
    brokerageRegisteredName: input.brokerageRegisteredName ?? null,
    fallbackTitle: input.agent ? null : input.fallbackTitle,
    primaryColor: mapped.colors.primary,
    surface:
      input.workspaceSlug === HIGH_OCTANE_STAGING_WORKSPACE_SLUG ? "dark" : "light",
    emailHeadshotAssociation: input.emailHeadshotAssociation ?? null,
  });

  const footerLegal = normalizeTenantEmailFooterLegalText(
    mapped.footerLegalText,
  );
  const footerNote =
    footerLegal ||
    mapped.tagline?.trim() ||
    `${mapped.displayName} — Powered by HouzzatPRO`;

  return {
    workspaceId: input.workspaceId,
    displayName: mapped.displayName,
    logoUrl: absoluteEmailAssetUrl(designLogo ?? mapped.logoUrl, websiteUrl),
    primaryColor: mapped.colors.primary,
    websiteUrl,
    contactEmail,
    contactPhone,
    replyTo,
    fromOverride: enabledCustomFromHeader(input.identity),
    agent: input.agent,
    signatureHtml: signature.html,
    signatureText: signature.text,
    signatureContact: signature.shown,
    signaturePhotoUrl: signature.photoUrl,
    brokeragePhone: input.brokeragePhone?.trim() || null,
    brokerageAddress: input.brokerageAddress?.trim() || null,
    footerNote,
    poweredByHouzzatPro: mapped.poweredByHouzzatPro,
    presentation:
      input.workspaceSlug === HIGH_OCTANE_STAGING_WORKSPACE_SLUG
        ? "high-octane"
        : null,
  };
}

/**
 * Workspace brand, signature, and sender fields for one tenant.
 * Does not consult the rollout flag. Callers that must stay on the Houzzat
 * shell while branding is off should use resolveTenantEmailBrand.
 */
export async function resolveWorkspaceEmailBrand(
  input: TenantEmailBrandResolveInput,
  deps: TenantEmailBrandDeps = createDefaultTenantEmailBrandDeps(),
): Promise<TenantEmailBrand | null> {
  const workspaceId = input.workspaceId?.trim();
  if (!workspaceId) return null;
  const workspaceSlug = deps.loadWorkspaceSlug
    ? await deps.loadWorkspaceSlug(workspaceId)
    : null;

  const [branding, identity, professional, websiteUrl] = await Promise.all([
    deps.loadBranding(workspaceId),
    deps.loadEmailIdentity(workspaceId),
    deps.loadProfessionalIdentity(workspaceId),
    deps.resolveWebsiteUrl(workspaceId),
  ]);

  let agent: TenantEmailAgentIdentity | null = null;
  const preferred = input.preferredAgentUserId?.trim();
  if (preferred) {
    // Explicit preferred authority: validate that agent only.
    // Never fall through to lead/customer assignees (wrong-person risk).
    agent = await deps.loadAgentInWorkspace(workspaceId, preferred);
  } else {
    if (input.leadId?.trim()) {
      agent = await deps.loadAssignedAgentForLead(
        workspaceId,
        input.leadId.trim(),
      );
    }
    if (!agent && input.customerId?.trim()) {
      agent = await deps.loadAssignedAgentForCustomer(
        workspaceId,
        input.customerId.trim(),
      );
    }
  }

  // Optional association only — never abort brand/signature assembly on lookup
  // failure. Soft-fail does NOT make pre-migration deploy safe for photo upload
  // clear paths; migration-first remains mandatory for AgentEmailHeadshot.
  const emailHeadshotAssociation = agent
    ? await loadAgentEmailHeadshotAssociationBestEffort(
        deps,
        workspaceId,
        agent.userId,
      )
    : null;

  return assembleTenantEmailBrand({
    workspaceId,
    branding,
    identity,
    agent,
    websiteUrl,
    brokerageRegisteredName: professional?.brokerageRegisteredName ?? null,
    brokeragePhone: professional?.brokeragePhone ?? null,
    brokerageAddress: professional?.brokerageAddress ?? null,
    fallbackTitle: professional?.agentDesignation ?? null,
    fallbackName: professional?.agentRegisteredName ?? null,
    fallbackPhone: professional?.agentCellPhone ?? null,
    emailHeadshotAssociation,
    workspaceSlug,
  });
}

export async function resolveTenantEmailBrand(
  input: TenantEmailBrandResolveInput,
  deps: TenantEmailBrandDeps = createDefaultTenantEmailBrandDeps(),
  env: NodeJS.ProcessEnv = process.env,
): Promise<TenantEmailBrand | null> {
  const workspaceId = input.workspaceId?.trim();
  if (!workspaceId) return null;
  const brandingEnabled = isTenantEmailBrandingEnabledForWorkspace(
    workspaceId,
    env,
  );
  const brand = await resolveWorkspaceEmailBrand(input, deps);
  if (!brand) return null;
  if (!brandingEnabled && brand.presentation !== "high-octane") return null;
  return brand;
}

/**
 * Chrome for a customer email about one lead.
 * Signature agent is the lead assignee (then the customer's latest assigned
 * lead). The logged-in user, workspace owner, and preferred sender are not
 * substituted. When tenant branding is off, only the signature is returned so
 * Houzzat keeps its existing shell.
 */
export async function resolveLeadCustomerEmailChrome(
  input: {
    workspaceId: string;
    leadId?: string | null;
    customerId?: string | null;
  },
  deps: TenantEmailBrandDeps = createDefaultTenantEmailBrandDeps(),
  env: NodeJS.ProcessEnv = process.env,
): Promise<{ chrome: EmailBrandChrome; replyTo: string | null } | null> {
  const workspaceId = input.workspaceId?.trim();
  if (!workspaceId) return null;

  const branded = await resolveTenantEmailBrand(
    {
      workspaceId,
      leadId: input.leadId,
      customerId: input.customerId,
    },
    deps,
    env,
  );
  if (branded) {
    return { chrome: toEmailBrandChrome(branded), replyTo: branded.replyTo };
  }

  let agent: TenantEmailAgentIdentity | null = null;
  if (input.leadId?.trim()) {
    agent = await deps.loadAssignedAgentForLead(workspaceId, input.leadId.trim());
  }
  if (!agent && input.customerId?.trim()) {
    agent = await deps.loadAssignedAgentForCustomer(
      workspaceId,
      input.customerId.trim(),
    );
  }
  const emailHeadshotAssociation = agent
    ? await loadAgentEmailHeadshotAssociationBestEffort(
        deps,
        workspaceId,
        agent.userId,
      )
    : null;
  const [branding, identity, professional, websiteUrl] = await Promise.all([
    deps.loadBranding(workspaceId),
    deps.loadEmailIdentity(workspaceId),
    deps.loadProfessionalIdentity(workspaceId),
    deps.resolveWebsiteUrl(workspaceId),
  ]);
  const assembled = assembleTenantEmailBrand({
    workspaceId,
    branding,
    identity,
    agent,
    websiteUrl,
    brokerageRegisteredName: professional?.brokerageRegisteredName ?? null,
    brokeragePhone: professional?.brokeragePhone ?? null,
    brokerageAddress: professional?.brokerageAddress ?? null,
    fallbackTitle: professional?.agentDesignation ?? null,
    fallbackName: professional?.agentRegisteredName ?? null,
    fallbackPhone: professional?.agentCellPhone ?? null,
    emailHeadshotAssociation,
  });
  return {
    chrome: {
      footerSignatureHtml: assembled.signatureHtml,
      agentSignatureText: assembled.signatureText,
      agentFromLabel: assembled.agent?.name || assembled.displayName,
      brandWebsiteUrl: assembled.websiteUrl,
      ...(assembled.presentation ? { presentation: assembled.presentation } : {}),
    },
    replyTo: null,
  };
}

/**
 * Best-effort read of AgentEmailHeadshot. Lookup errors are logged and treated
 * as "no association" so branding-enabled emails still send with canonical
 * User.image (or no photo). Does not catch errors from other brand deps.
 */
async function loadAgentEmailHeadshotAssociationBestEffort(
  deps: TenantEmailBrandDeps,
  workspaceId: string,
  userId: string,
): Promise<AgentEmailHeadshotAssociationView | null> {
  try {
    return await deps.loadAgentEmailHeadshotAssociation(workspaceId, userId);
  } catch (error) {
    const code =
      error && typeof error === "object" && "code" in error
        ? String((error as { code: unknown }).code)
        : null;
    console.warn(
      "[tenant-email-brand] email headshot association lookup failed",
      {
        workspaceId,
        userId,
        code,
        reason: error instanceof Error ? error.name : "unknown",
      },
    );
    return null;
  }
}
