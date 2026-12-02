import { SITE_NAME, SITE_URL } from "@/lib/constants";
import { HIGH_OCTANE_LOGO_URL } from "@/lib/tenancy/templates/resolve-royal-collection-view";
import {
  footerContactColor,
  resistAddressAutodetect,
  resolveEmailFooterWordmark,
} from "@/lib/email/footer-presentation";
import { buildTelHref } from "@/lib/email/phone-display";
import {
  formatHiddenEmailPreheaderHtml,
  resolveEmailPreheader,
} from "@/lib/email/preheader";

export const EMAIL_MINT_GRADIENT =
  "linear-gradient(160deg,#ecfdf5 0%,#a7f3d0 48%,#6ee7b7 100%)";

/** Dark-green house mark — readable on the mint hero (white mark is not). */
export const EMAIL_HERO_HOUSE_MARK_DARK_GREEN_PATH =
  "/images/houzzat-house-mark-dark-green.png" as const;

const FOOTER_PHOTO_PX = 72;
const FOOTER_SIGNATURE_MARKER = 'data-houzzat-email-footer-signature="1"';

/**
 * Prefer the dark-green Houzzat house mark in email heroes.
 * The stock white mark disappears on the mint gradient.
 */
export function resolveEmailHeroLogoUrl(
  logoUrl: string | null | undefined,
): string | null {
  const raw = logoUrl?.trim();
  if (!raw) return null;
  if (/dark-green/i.test(raw)) return raw;
  if (/houzzat-house-mark\.png(\?|#|$)/i.test(raw)) {
    return raw.replace(
      /houzzat-house-mark\.png/i,
      "houzzat-house-mark-dark-green.png",
    );
  }
  return raw;
}

export function emailLayout(input: {
  /**
   * Preferred inbox preview. When missing or an echo of subject/title,
   * a short preview is derived from body text/HTML (then subtitle).
   */
  preheader?: string | null;
  /** Inbox subject — used only to avoid duplicating it in the preview. */
  subject?: string | null;
  /** Optional plain body used before HTML stripping for higher-quality previews. */
  preheaderBodyText?: string | null;
  title: string;
  /** Optional line under the hero title. */
  subtitle?: string | null;
  bodyHtml: string;
  footerNote?: string | null;
  /** The single agent or tenant signature, rendered in the footer. */
  footerSignatureHtml?: string | null;
  /** Circular agent headshot beside the legal footer (branded mail). */
  footerAgentPhotoUrl?: string | null;
  /** Alt text for footerAgentPhotoUrl. */
  footerAgentPhotoAlt?: string | null;
  unsubscribeUrl?: string | null;
  preferencesManageUrl?: string | null;
  /** Presentation-only GET intent. Must not be a mutating endpoint. */
  unsubscribeIntentUrl?: string | null;
  /** Tenant/workspace brand label for hero (defaults to SITE_NAME). */
  brandLabel?: string | null;
  /** Absolute tenant logo URL when available. */
  brandLogoUrl?: string | null;
  /** Tenant primary accent for hero text (optional). */
  brandPrimaryColor?: string | null;
  /** Tenant public website origin (footer wordmark link). Defaults to SITE_URL. */
  brandWebsiteUrl?: string | null;
  /** Formatted office telephone, already display-formatted. */
  footerOfficePhone?: string | null;
  /** Street line of the office address. */
  footerOfficeStreet?: string | null;
  /** City, province, and postal code. */
  footerOfficeLocality?: string | null;
  /**
   * HIGH OCTANE only. Absent or any other value keeps the shared mint layout
   * used by every other tenant.
   */
  presentation?: "high-octane" | null;
}): string {
  if (input.presentation === "high-octane") {
    return renderHighOctaneEmailDocument(input);
  }
  const brandLabel = input.brandLabel?.trim() || SITE_NAME;
  const brandColor = input.brandPrimaryColor?.trim() || "#047857";
  const websiteUrl = input.brandWebsiteUrl?.trim() || SITE_URL;
  const heroLogoUrl = resolveEmailHeroLogoUrl(input.brandLogoUrl);
  // Compact mark above the textmark — left-aligned with the headline block.
  const logo = heroLogoUrl
    ? `<img src="${escapeAttr(heroLogoUrl)}" alt="${escapeHtml(brandLabel)}" width="48" height="48" style="display:block;width:48px;height:48px;max-width:48px;margin:0 0 8px;border:0;padding:0" />`
    : "";
  const resolvedPreheader = resolveEmailPreheader({
    explicit: input.preheader,
    subject: input.subject,
    title: input.title,
    subtitle: input.subtitle,
    brandLabel,
    footerNote: input.footerNote,
    bodyText: input.preheaderBodyText,
    bodyHtml: input.bodyHtml,
  });
  const preheader = formatHiddenEmailPreheaderHtml(
    resolvedPreheader,
    escapeHtml,
  );
  const unsub = input.preferencesManageUrl
    ? `<p style="margin:12px 0 0;font-size:12px;line-height:1.5;color:#047857">
         <a href="${escapeAttr(input.preferencesManageUrl)}" style="color:#047857;text-decoration:underline">Manage email preferences</a>
         ${
           input.unsubscribeIntentUrl
             ? ` · <a href="${escapeAttr(input.unsubscribeIntentUrl)}" style="color:#047857;text-decoration:underline">Unsubscribe</a>`
             : ""
         }
       </p>`
    : input.unsubscribeUrl
      ? `<p style="margin:12px 0 0;font-size:12px;line-height:1.5;color:#047857">
         <a href="${escapeAttr(input.unsubscribeUrl)}" style="color:#047857;text-decoration:underline">Unsubscribe / email preferences</a>
       </p>`
      : "";
  const subtitle = input.subtitle?.trim()
    ? `<p style="margin:8px 0 0;font-size:15px;line-height:1.5;color:#115e59">${escapeHtml(input.subtitle.trim())}</p>`
    : "";
  const footerInk = footerContactColor(brandColor, "light");
  const footerHtml = resolveRenderedFooterLegalHtml(input.footerNote);
  const footerBlock = formatEmailFooterSignatureHtml({
    footerNoteHtml: footerHtml,
    signatureHtml: input.footerSignatureHtml,
    photoUrl: input.footerAgentPhotoUrl,
    photoAlt: input.footerAgentPhotoAlt,
    wordmarkHtml: formatEmailFooterWordmarkHtml({
      displayName: brandLabel,
      logoUrl: input.brandLogoUrl,
      websiteUrl,
      presentation: null,
      textColor: "#14201C",
    }),
    officeHtml: formatEmailFooterOfficeHtml({
      phone: input.footerOfficePhone,
      street: input.footerOfficeStreet,
      locality: input.footerOfficeLocality,
      color: footerInk,
    }),
    unsubHtml: unsub,
  });

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width,initial-scale=1" />
  <meta name="format-detection" content="telephone=no,address=no,email=no,date=no" />
  <title>${escapeHtml(input.title)}</title>
  <!--[if mso]><style>table,td{font-family:Arial,sans-serif!important}</style><![endif]-->
</head>
<body style="margin:0;padding:0;background:#e8f5f0;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',sans-serif;width:100% !important">
  ${preheader}
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="width:100%;background:#e8f5f0;padding:20px 12px">
    <tr>
      <td align="center" style="padding:0">
        <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="width:100%;max-width:680px;border-radius:20px;overflow:hidden;background:#ecfdf5;background-image:${EMAIL_MINT_GRADIENT};border:1px solid #a7f3d0">
          <tr>
            <td align="left" style="width:100%;background:#d1fae5;background-image:${EMAIL_MINT_GRADIENT};padding:20px 24px 16px;text-align:left;border-radius:20px 20px 0 0">
              ${logo}
              <p style="margin:0;font-size:11px;font-weight:800;letter-spacing:0.16em;text-transform:uppercase;color:${escapeAttr(brandColor)}">${escapeHtml(brandLabel)}</p>
              <h1 style="margin:8px 0 0;font-size:28px;line-height:1.15;font-weight:800;color:#064e3b;letter-spacing:-0.02em">${escapeHtml(input.title)}</h1>
              ${subtitle}
            </td>
          </tr>
          <tr>
            <td style="width:100%;background:rgba(236,253,245,0.92);padding:24px;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',sans-serif;font-size:15px;line-height:1.55;color:#115e59">
              ${input.bodyHtml}
            </td>
          </tr>
          <tr>
            <td style="width:100%;background:#a7f3d0;background-image:linear-gradient(160deg,#a7f3d0 0%,#6ee7b7 100%);padding:20px 24px;border-top:1px solid #6ee7b7;border-radius:0 0 20px 20px;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',sans-serif">
              ${footerBlock}
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`;
}

/**
 * One footer: the agent or tenant signature, a divider, the tenant website,
 * then the legal disclosure and preference links.
 */
function formatEmailFooterWordmarkHtml(input: {
  displayName: string;
  logoUrl?: string | null;
  websiteUrl: string;
  presentation?: "high-octane" | null;
  textColor: string;
}): string {
  const wordmark = resolveEmailFooterWordmark({
    displayName: input.displayName,
    logoUrl: input.logoUrl,
    websiteUrl: input.websiteUrl,
    presentation: input.presentation,
  });
  switch (wordmark.kind) {
    case "image":
      return `<p style="margin:0;"><a href="${escapeAttr(input.websiteUrl)}" style="text-decoration:none;border:0;"><img data-houzzat-email-footer-wordmark="1" src="${escapeAttr(wordmark.src)}" alt="${escapeAttr(wordmark.alt)}" width="220" style="display:block;width:220px;max-width:100%;height:auto;border:0;outline:none;text-decoration:none;" /></a></p>`;
    case "text": {
      const color = escapeAttr(input.textColor);
      return `<p style="margin:0;font-family:Fraunces,Georgia,'Times New Roman',serif;font-size:22px;line-height:1.15;font-weight:500;letter-spacing:-0.025em;"><a data-houzzat-email-footer-wordmark="1" href="${escapeAttr(input.websiteUrl)}" style="color:${color};text-decoration:none;"><font color="${color}" style="color:${color};text-decoration:none;">${escapeHtml(wordmark.label)}</font></a></p>`;
    }
    default: {
      const unreachable: never = wordmark;
      return unreachable;
    }
  }
}

function formatEmailFooterOfficeHtml(input: {
  phone?: string | null;
  street?: string | null;
  locality?: string | null;
  color: string;
}): string {
  const color = escapeAttr(input.color);
  const labelStyle = `padding:0 10px 4px 0;font-size:13px;line-height:1.45;color:${color};font-weight:700;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Arial,sans-serif;white-space:nowrap;vertical-align:top;text-decoration:none;`;
  const valueStyle = `padding:0 0 4px 0;font-size:13px;line-height:1.45;color:${color};font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Arial,sans-serif;vertical-align:top;text-decoration:none;`;
  const rows: string[] = [];
  const phone = input.phone?.trim() || "";
  const street = input.street?.trim() || "";
  const locality = input.locality?.trim() || "";
  if (phone) {
    const tel = buildTelHref(phone);
    const text = `<font color="${color}" style="color:${color};text-decoration:none;">${escapeHtml(phone)}</font>`;
    const value = tel
      ? `<a href="${escapeAttr(tel)}" style="color:${color};text-decoration:none;">${text}</a>`
      : text;
    rows.push(
      `<tr><td style="${labelStyle}">Office No:</td><td style="${valueStyle}">${value}</td></tr>`,
    );
  }
  if (street || locality) {
    const parts = [street, locality].filter((part) => part.length > 0);
    const value = parts
      .map(
        (part) =>
          `<font color="${color}" style="color:${color};text-decoration:none;">${escapeHtml(resistAddressAutodetect(part))}</font>`,
      )
      .join("<br />\n");
    rows.push(
      `<tr><td style="${labelStyle}">Address:</td><td style="${valueStyle}">${value}</td></tr>`,
    );
  }
  if (rows.length === 0) return "";
  return `<table data-houzzat-email-office-contact="1" role="presentation" cellpadding="0" cellspacing="0" border="0" style="margin:12px 0 0;border-collapse:collapse;">${rows.join("")}</table>`;
}

function formatEmailFooterSignatureHtml(input: {
  footerNoteHtml: string;
  signatureHtml?: string | null;
  photoUrl?: string | null;
  photoAlt?: string | null;
  wordmarkHtml: string;
  officeHtml: string;
  unsubHtml: string;
}): string {
  const signature = input.signatureHtml?.trim() || "";
  const photo = signature ? "" : input.photoUrl?.trim() || "";
  const photoAlt = input.photoAlt?.trim() || "Agent photo";
  const divider = signature
    ? `<div style="margin:14px 0 12px;border-top:1px solid rgba(6,78,59,0.22);font-size:0;line-height:0">&nbsp;</div>`
    : "";
  const legalColumn = `
    ${signature}
    ${divider}
    ${input.wordmarkHtml}
    ${input.officeHtml}
    ${
      input.footerNoteHtml.trim()
        ? `<p style="margin:10px 0 0;font-size:12px;line-height:1.5;color:#115e59">
      ${input.footerNoteHtml}
    </p>`
        : ""
    }
    ${input.unsubHtml}`;

  if (!photo) {
    return `<div ${FOOTER_SIGNATURE_MARKER}>${legalColumn}</div>`;
  }

  return `<table ${FOOTER_SIGNATURE_MARKER} role="presentation" cellpadding="0" cellspacing="0" border="0" width="100%" style="border-collapse:collapse;mso-table-lspace:0pt;mso-table-rspace:0pt;width:100%">
    <tr>
      <td width="${FOOTER_PHOTO_PX + 14}" valign="top" style="width:${FOOTER_PHOTO_PX + 14}px;padding:0 14px 0 0;vertical-align:top">
        <img src="${escapeAttr(photo)}" width="${FOOTER_PHOTO_PX}" height="${FOOTER_PHOTO_PX}" alt="${escapeAttr(photoAlt)}" style="display:block;width:${FOOTER_PHOTO_PX}px;height:${FOOTER_PHOTO_PX}px;border-radius:50%;border:0" />
      </td>
      <td valign="top" style="padding:0;vertical-align:top">
        ${legalColumn}
      </td>
    </tr>
  </table>`;
}

/** Primary mint CTA (pill). */
export function ctaButton(href: string, label: string) {
  return `<p style="margin:22px 0 8px;text-align:center">
    <a href="${escapeAttr(href)}" style="display:inline-block;background:#ecfdf5;background-image:linear-gradient(135deg,#ecfdf5 0%,#6ee7b7 100%);color:#064e3b;text-decoration:none;font-weight:700;font-size:14px;line-height:1.2;padding:12px 20px;border-radius:999px;border:1.5px solid #34d399;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',sans-serif">${escapeHtml(label)}</a>
  </p>`;
}

/** White card with mint border for listing / detail callouts. */
export function infoCard(innerHtml: string) {
  return `<div style="margin:16px 0;padding:18px 20px;border-radius:12px;background:#ffffff;border:1px solid #a7f3d0">${innerHtml}</div>`;
}

export const EMAIL_LAYOUT_DEFAULT_FOOTER_NOTE =
  "GTA Real Estate — Just a click away." as const;

/**
 * HTML for a footer note that was actually supplied.
 * An empty string means the caller removed duplicate contact lines and wants
 * no legal paragraph. Null still uses the historical default note.
 */
function resolveRenderedFooterLegalHtml(
  footerNote: string | null | undefined,
): string {
  if (footerNote == null) return formatEmailFooterNoteHtml(null);
  if (!footerNote.trim()) return "";
  return formatEmailFooterNoteHtml(footerNote);
}

/**
 * Escape footer copy and preserve line breaks for HTML email clients.
 * Stored legal text is never interpreted as HTML.
 */
export function formatEmailFooterNoteHtml(
  footerNote: string | null | undefined,
): string {
  const normalized = (footerNote ?? "")
    .replace(/\r\n/g, "\n")
    .replace(/\r/g, "\n")
    .split("\n")
    .map((line) => line.trim())
    .filter((line) => line.length > 0)
    .join("\n");
  const text = normalized || EMAIL_LAYOUT_DEFAULT_FOOTER_NOTE;
  return escapeHtml(text).replaceAll("\n", "<br />\n");
}

export function escapeHtml(value: string) {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

export function escapeAttr(value: string) {
  return escapeHtml(value).replaceAll("'", "&#39;");
}

const HIGH_OCTANE_NAVY = "#071629";
const HIGH_OCTANE_GOLD = "#C8A66A";
const HIGH_OCTANE_IVORY = "#F4EFE6";
const HIGH_OCTANE_INK = "#3E4A56";

const MINT_CTA_STYLE =
  "display:inline-block;background:#ecfdf5;background-image:linear-gradient(135deg,#ecfdf5 0%,#6ee7b7 100%);color:#064e3b;text-decoration:none;font-weight:700;font-size:14px;line-height:1.2;padding:12px 20px;border-radius:999px;border:1.5px solid #34d399;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',sans-serif";

const HIGH_OCTANE_CTA_STYLE =
  "display:inline-block;background:#C8A66A;color:#071629;text-decoration:none;font-weight:700;font-size:14px;line-height:1.2;padding:14px 22px;border-radius:0;border:1px solid #C8A66A;font-family:Georgia,'Times New Roman',serif";

/** Recolor shared body fragments so only the HIGH OCTANE shell is royal. */
export function presentHighOctaneEmailBody(html: string): string {
  return html
    .replaceAll(MINT_CTA_STYLE, HIGH_OCTANE_CTA_STYLE)
    .replaceAll("#115e59", HIGH_OCTANE_INK)
    .replaceAll("#047857", "#5c5346")
    .replaceAll("#064e3b", HIGH_OCTANE_NAVY)
    .replaceAll("#a7f3d0", "#e4d7c3")
    .replaceAll("#ecfdf5", "#f7f3eb")
    .replaceAll("border-radius:12px", "border-radius:0")
    .replaceAll("border-radius:10px", "border-radius:0")
    .replaceAll("border-radius:999px", "border-radius:0");
}

function renderHighOctaneEmailDocument(input: {
  preheader?: string | null;
  subject?: string | null;
  preheaderBodyText?: string | null;
  title: string;
  subtitle?: string | null;
  bodyHtml: string;
  footerNote?: string | null;
  footerSignatureHtml?: string | null;
  footerAgentPhotoUrl?: string | null;
  footerAgentPhotoAlt?: string | null;
  unsubscribeUrl?: string | null;
  preferencesManageUrl?: string | null;
  unsubscribeIntentUrl?: string | null;
  brandLabel?: string | null;
  brandLogoUrl?: string | null;
  brandPrimaryColor?: string | null;
  brandWebsiteUrl?: string | null;
  footerOfficePhone?: string | null;
  footerOfficeStreet?: string | null;
  footerOfficeLocality?: string | null;
}): string {
  const brandLabel = input.brandLabel?.trim() || "HIGH OCTANE";
  const websiteUrl = input.brandWebsiteUrl?.trim() || SITE_URL;
  const suppliedLogo = input.brandLogoUrl?.trim() || HIGH_OCTANE_LOGO_URL;
  const logoUrl = /^https?:\/\//i.test(suppliedLogo)
    ? suppliedLogo
    : `${websiteUrl}${suppliedLogo.startsWith("/") ? "" : "/"}${suppliedLogo}`;
  const logo = logoUrl
    ? `<img src="${escapeAttr(logoUrl)}" alt="${escapeHtml(brandLabel)}" width="220" style="display:block;width:220px;max-width:100%;height:auto;margin:0 0 16px;border:0;padding:0" />`
    : "";
  const resolvedPreheader = resolveEmailPreheader({
    explicit: input.preheader,
    subject: input.subject,
    title: input.title,
    subtitle: input.subtitle,
    brandLabel,
    footerNote: input.footerNote,
    bodyText: input.preheaderBodyText,
    bodyHtml: input.bodyHtml,
  });
  const preheader = formatHiddenEmailPreheaderHtml(
    resolvedPreheader,
    escapeHtml,
  );
  const subtitle = input.subtitle?.trim()
    ? `<p style="margin:10px 0 0;font-size:15px;line-height:1.5;color:#F4EFE6;font-family:Georgia,'Times New Roman',serif">${escapeHtml(input.subtitle.trim())}</p>`
    : "";
  const signature = input.footerSignatureHtml?.trim() || "";
  const photoUrl = signature ? "" : input.footerAgentPhotoUrl?.trim() || "";
  const photo = photoUrl
    ? `<img src="${escapeAttr(photoUrl)}" alt="${escapeHtml(input.footerAgentPhotoAlt?.trim() || brandLabel)}" width="56" height="56" style="display:block;width:56px;height:56px;border-radius:0;object-fit:cover;border:0" />`
    : "";
  const note = input.footerNote?.trim() || "";
  const noteIsPoweredOnly = /^powered by houzzatpro\.?$/i.test(note);
  const noteHtml =
    note && !noteIsPoweredOnly
      ? `<p style="margin:0 0 12px;font-size:13px;line-height:1.55;color:#F4EFE6">${formatEmailFooterNoteHtml(note)}</p>`
      : "";
  const preferenceLinks = input.preferencesManageUrl
    ? `<a href="${escapeAttr(input.preferencesManageUrl)}" style="color:${HIGH_OCTANE_GOLD};text-decoration:underline">Manage email preferences</a>${
        input.unsubscribeIntentUrl
          ? ` &nbsp;·&nbsp; <a href="${escapeAttr(input.unsubscribeIntentUrl)}" style="color:${HIGH_OCTANE_GOLD};text-decoration:underline">Unsubscribe</a>`
          : ""
      }`
    : input.unsubscribeUrl
      ? `<a href="${escapeAttr(input.unsubscribeUrl)}" style="color:${HIGH_OCTANE_GOLD};text-decoration:underline">Unsubscribe</a>`
      : "";
  const body = presentHighOctaneEmailBody(input.bodyHtml);

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width,initial-scale=1" />
  <meta name="format-detection" content="telephone=no,address=no,email=no,date=no" />
  <title>${escapeHtml(input.title)}</title>
  <!--[if mso]><style>table,td{font-family:Arial,sans-serif!important}</style><![endif]-->
</head>
<body data-email-presentation="high-octane" style="margin:0;padding:0;background:${HIGH_OCTANE_IVORY};font-family:Arial,Helvetica,sans-serif;width:100% !important">
  ${preheader}
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="width:100%;background:${HIGH_OCTANE_IVORY};padding:24px 12px">
    <tr>
      <td align="center" style="padding:0">
        <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="width:100%;max-width:600px;border-radius:0;background:#ffffff;border:1px solid #e4d7c3">
          <tr>
            <td align="left" style="width:100%;background:${HIGH_OCTANE_NAVY};padding:28px 28px 24px;border-radius:0;border-bottom:3px solid ${HIGH_OCTANE_GOLD}">
              ${logo}
              <p style="margin:0;font-size:11px;font-weight:700;letter-spacing:0.22em;text-transform:uppercase;color:${HIGH_OCTANE_GOLD};font-family:Georgia,'Times New Roman',serif">${escapeHtml(brandLabel)}</p>
              <h1 style="margin:12px 0 0;font-size:28px;line-height:1.15;font-weight:500;color:#ffffff;letter-spacing:0;font-family:Georgia,'Times New Roman',serif">${escapeHtml(input.title)}</h1>
              ${subtitle}
            </td>
          </tr>
          <tr>
            <td style="width:100%;background:#ffffff;padding:28px;font-family:Arial,Helvetica,sans-serif;font-size:15px;line-height:1.6;color:${HIGH_OCTANE_INK}">
              ${body}
            </td>
          </tr>
          <tr>
            <td style="width:100%;background:${HIGH_OCTANE_NAVY};padding:22px 28px;border-radius:0;font-family:Arial,Helvetica,sans-serif">
              ${signature}
              ${signature ? `<div style="margin:14px 0 12px;border-top:1px solid rgba(200,166,106,0.45);font-size:0;line-height:0">&nbsp;</div>` : ""}
              <table role="presentation" cellpadding="0" cellspacing="0" border="0">
                <tr>
                  ${photo ? `<td valign="top" style="padding:0 14px 0 0">${photo}</td>` : ""}
                  <td valign="top" style="font-family:Arial,Helvetica,sans-serif">
                    ${formatEmailFooterWordmarkHtml({
                      displayName: brandLabel,
                      logoUrl: input.brandLogoUrl,
                      websiteUrl,
                      presentation: "high-octane",
                      textColor: HIGH_OCTANE_IVORY,
                    })}
                    ${formatEmailFooterOfficeHtml({
                      phone: input.footerOfficePhone,
                      street: input.footerOfficeStreet,
                      locality: input.footerOfficeLocality,
                      color: HIGH_OCTANE_IVORY,
                    })}
                    ${noteHtml}
                    <p style="margin:10px 0 0;font-size:12px;line-height:1.5"><a href="https://houzzatpro.com" style="color:${HIGH_OCTANE_GOLD};text-decoration:underline">Powered by HouzzatPRO.com</a></p>
                    ${preferenceLinks ? `<p style="margin:10px 0 0;font-size:12px;line-height:1.5">${preferenceLinks}</p>` : ""}
                  </td>
                </tr>
              </table>
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`;
}
