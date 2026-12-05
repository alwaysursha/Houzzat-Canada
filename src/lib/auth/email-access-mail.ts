import { ctaButton, emailLayout, escapeHtml } from "@/lib/email/layout";
import type { RenderedEmail } from "@/lib/email/templates";

export function renderEmailAccessEmail(input: {
  brandName: string;
  accessUrl: string;
}): RenderedEmail {
  const brand = input.brandName.trim() || "your real estate team";
  const subject = `Continue to ${brand}`;
  const text = [
    `Continue to ${brand}.`,
    "",
    "Open this secure link and choose Continue. It works once and expires soon.",
    input.accessUrl,
    "",
    "If you did not ask for this, you can ignore this email.",
  ].join("\n");
  const html = emailLayout({
    title: `Continue to ${brand}`,
    subtitle: "Open the page from your email on this website.",
    preheader: "Secure link inside",
    bodyHtml: `
      <p style="margin:0 0 12px;color:#115e59">Use the button below to continue on ${escapeHtml(brand)}.</p>
      ${ctaButton(input.accessUrl, "Continue")}
      <p style="margin:16px 0 0;font-size:13px;color:#047857">This link works once. If you did not ask for it, you can ignore this email.</p>
    `,
  });
  return { subject, text, html, kind: "email_access" };
}
