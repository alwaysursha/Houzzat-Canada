/**
 * Universal Letter CMA. One document for the public page, print, and PDF.
 * Brand colour, logo, and agent details come from the presentation DTO.
 */

import { formatPrice } from "@/lib/listings/constants";
import type { CmaPresentationComp, CmaPresentationDto } from "@/lib/cma/presentation";
import { reportPalette } from "@/lib/cma/report-theme";

function esc(value: unknown): string {
  const s = typeof value === "string" ? value : value == null ? "" : String(value);
  return s
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function money(n: number | null | undefined): string {
  if (n == null || !Number.isFinite(n)) return "—";
  return formatPrice(n);
}

function signedMoney(n: number | null | undefined): string {
  if (n == null || !Number.isFinite(n)) return "—";
  const formatted = formatPrice(Math.abs(n));
  if (n > 0) return `+${formatted}`;
  if (n < 0) return `−${formatted}`;
  return formatted;
}

function photo(url: string | null, alt: string, className: string): string {
  if (!url || url.startsWith("blob:")) return "";
  return `<img class="${className}" src="${esc(url)}" alt="${esc(alt)}" />`;
}

function specs(items: Array<{ label: string; value: string | null }>): string {
  const visible = items.filter((item) => item.value);
  if (visible.length === 0) return "";
  return `<ul class="specs">${visible
    .map(
      (item) =>
        `<li><span>${esc(item.label)}</span><strong>${esc(item.value)}</strong></li>`,
    )
    .join("")}</ul>`;
}

function rangeBar(dto: CmaPresentationDto): string {
  const analysis = dto.analysis;
  const recommended = dto.recommendation.listPrice;
  if (
    !analysis ||
    analysis.indicatedLow == null ||
    analysis.indicatedHigh == null ||
    analysis.indicatedLow >= analysis.indicatedHigh
  ) {
    return "";
  }
  const points = [
    analysis.actualLow,
    analysis.actualHigh,
    analysis.adjustedLow,
    analysis.adjustedHigh,
    analysis.indicatedLow,
    analysis.indicatedHigh,
    recommended,
  ].filter((value): value is number => value != null && Number.isFinite(value));
  const floor = Math.min(...points);
  const ceiling = Math.max(...points);
  const span = ceiling - floor;
  if (span <= 0) return "";
  const place = (value: number) => ((value - floor) / span) * 100;
  const left = place(analysis.indicatedLow);
  const width = Math.max(place(analysis.indicatedHigh) - left, 1.5);
  const marker =
    recommended != null
      ? `<i class="marker" style="left:${place(recommended).toFixed(2)}%"></i>`
      : "";
  return `<div class="range" aria-hidden="true"><div class="range-track"><b style="left:${left.toFixed(2)}%;width:${width.toFixed(2)}%"></b>${marker}</div><p class="range-caption">Bar shows the system-supported indicated range. The mark is the recommended listing price.</p></div>`;
}

function cover(dto: CmaPresentationDto, paletteAccent: string): string {
  const subject = dto.subject;
  const address = [subject.addressLine, subject.unitNumber, subject.city]
    .filter(Boolean)
    .join(", ");
  const logo = photo(dto.brand.logoUrl, "", "logo");
  const portrait = photo(dto.agent.photoUrl, "", "portrait");
  const coverPhoto = photo(subject.photoUrl, "", "cover-photo");
  const contacts = [
    dto.agent.phone,
    dto.agent.email,
    dto.agent.website,
  ].filter((value): value is string => Boolean(value?.trim()));
  const brokerage = [
    dto.brand.brokerageName,
    dto.brand.website,
  ].filter((value): value is string => Boolean(value?.trim()));
  const client = dto.preparedForName
    ? `<p class="client">Prepared for ${esc(dto.preparedForName)}</p>`
    : "";
  const visual = coverPhoto
    ? coverPhoto
    : `<div class="cover-summary">${specs([
        { label: "Type", value: subject.propertyType },
        { label: "Beds", value: subject.beds == null ? null : String(subject.beds) },
        { label: "Baths", value: subject.baths == null ? null : String(subject.baths) },
        {
          label: "Interior",
          value: subject.sqft == null ? null : `${subject.sqft.toLocaleString("en-CA")} sq ft`,
        },
      ])}</div>`;
  return `<section class="cover${coverPhoto ? " has-photo" : ""}">
    <div class="brand-row">${logo}<div><p class="business">${esc(dto.brand.displayName)}</p>${brokerage.length ? `<p class="quiet">${esc(brokerage.join(" · "))}</p>` : ""}</div></div>
    <p class="kicker" style="color:${paletteAccent}">Comparative Market Analysis</p>
    <h1>${esc(address)}</h1>
    ${client}
    ${visual}
    <div class="agent-row">${portrait}<div><p class="agent-name">${esc(dto.agent.name)}</p>${dto.agent.designation ? `<p class="quiet">${esc(dto.agent.designation)}</p>` : ""}${contacts.length ? `<p class="quiet">${esc(contacts.join(" · "))}</p>` : ""}<p class="quiet">${esc(dto.preparedAt)}</p></div></div>
  </section>`;
}

function valuation(dto: CmaPresentationDto): string {
  const analysis = dto.analysis;
  if (!analysis) return "";
  const recommended = dto.recommendation.listPrice;
  const limited = analysis.confidence === "LIMITED" || analysis.confidence === "INSUFFICIENT";
  const figures: Array<{ label: string; value: string }> = [
    {
      label: "Actual median sold",
      value: money(analysis.medianSoldPrice),
    },
    {
      label: "Actual sold range",
      value:
        analysis.actualLow != null && analysis.actualHigh != null
          ? `${money(analysis.actualLow)} – ${money(analysis.actualHigh)}`
          : "—",
    },
    { label: "Adjusted median", value: money(analysis.adjustedMedian) },
    {
      label: "Adjusted range",
      value:
        analysis.adjustedLow != null && analysis.adjustedHigh != null
          ? `${money(analysis.adjustedLow)} – ${money(analysis.adjustedHigh)}`
          : "—",
    },
    {
      label: "Median sold per sq ft",
      value: analysis.medianPricePerSqft != null ? money(analysis.medianPricePerSqft) : "—",
    },
    { label: "Sold comparables", value: String(analysis.soldCompCount) },
    {
      label: "Competition",
      value: String(analysis.activeCompCount + analysis.conditionalCompCount),
    },
    { label: "Evidence", value: limited ? "Limited" : analysis.confidence },
  ];
  const indicated =
    analysis.indicatedLow != null && analysis.indicatedHigh != null
      ? `${money(analysis.indicatedLow)} – ${money(analysis.indicatedHigh)}`
      : "Not calculated";
  return `<section>
    <h2>Valuation summary</h2>
    <p class="recommend-label">Recommended listing price</p>
    <p class="recommend">${recommended != null ? money(recommended) : "Not set"}</p>
    ${dto.recommendation.note ? `<p class="lead">${esc(dto.recommendation.note)}</p>` : ""}
    <p class="quiet">System-supported indicated range ${esc(indicated)}. ${limited ? "This range is illustrative. The sold evidence is limited." : "Asking prices are not part of the sold calculation."}</p>
    ${rangeBar(dto)}
    <dl class="stats">${figures
      .map(
        (item) =>
          `<div><dt>${esc(item.label)}</dt><dd>${esc(item.value)}</dd></div>`,
      )
      .join("")}</dl>
    ${dto.searchCriteria ? `<p class="quiet">${esc(dto.searchCriteria)}</p>` : ""}
  </section>`;
}

function subjectSection(dto: CmaPresentationDto): string {
  const extra = dto.subject.photos.slice(dto.subject.photoUrl ? 1 : 0);
  const gallery = extra.length
    ? `<div class="gallery">${extra
        .map((url) => photo(url, "", "gallery-photo"))
        .join("")}</div>`
    : "";
  return `<section>
    <h2>Subject property</h2>
    ${specs(
      dto.subject.fields.map((field) => ({
        label: field.label,
        value: field.value,
      })),
    )}
    ${gallery}
  </section>`;
}

function soldCard(comp: CmaPresentationComp): string {
  const image = photo(comp.photoUrl, "", "comp-photo");
  const adjustment =
    comp.adjustmentAmount != null && (comp.adjustmentReason?.trim().length ?? 0) >= 3
      ? `<p class="quiet">Adjustment ${esc(signedMoney(comp.adjustmentAmount))}. ${esc(comp.adjustmentReason)}</p><p>Adjusted comparable price <strong>${esc(money(comp.adjustedPrice))}</strong></p>`
      : "";
  return `<article class="card ${image ? "" : "compact"}">
    ${image || `<p class="quiet">Photo unavailable</p>`}
    <div>
      <h3>${esc([comp.addressLine, comp.city].filter(Boolean).join(", "))}</h3>
      <p class="sold-price">${esc(money(comp.soldPrice))} <span>Sold${comp.soldAt ? ` ${esc(comp.soldAt.slice(0, 10))}` : ""}</span></p>
      ${comp.listPrice > 0 ? `<p class="asking">Original asking ${esc(money(comp.listPrice))}</p>` : ""}
      ${specs([
        { label: "Type", value: null },
        { label: "Beds", value: String(comp.beds) },
        { label: "Baths", value: String(comp.baths) },
        {
          label: "Interior",
          value: comp.sqft != null ? `${comp.sqft.toLocaleString("en-CA")} sq ft` : null,
        },
        { label: "Lot", value: comp.lotSizeArea },
        {
          label: "Per sq ft",
          value: comp.pricePerSqft != null ? money(comp.pricePerSqft) : null,
        },
        {
          label: "Distance",
          value: Number.isFinite(comp.distanceKm) ? `${comp.distanceKm.toFixed(1)} km` : null,
        },
        {
          label: "Days on market",
          value: comp.daysOnMarket > 0 ? String(comp.daysOnMarket) : null,
        },
      ])}
      ${comp.matchExplanation ? `<p class="quiet">${esc(comp.matchExplanation)}</p>` : ""}
      ${adjustment}
    </div>
  </article>`;
}

function competition(dto: CmaPresentationDto): string {
  const active = dto.competitionComps.filter((comp) => comp.role === "ACTIVE");
  const conditional = dto.competitionComps.filter((comp) => comp.role === "CONDITIONAL");
  if (active.length + conditional.length === 0) return "";
  const group = (title: string, comps: CmaPresentationComp[]) =>
    comps.length
      ? `<h3>${esc(title)}</h3>${comps
          .map(
            (comp) => `<article class="card compact">
              <div>
                ${comp.photoUrl ? "" : `<p class="quiet">Photo unavailable</p>`}
                <h3>${esc([comp.addressLine, comp.city].filter(Boolean).join(", "))}</h3>
                <p class="asking">Asking price ${esc(money(comp.listPrice))}</p>
                <p class="quiet">${esc([comp.beds + " bed", comp.baths + " bath", comp.sqft ? comp.sqft.toLocaleString("en-CA") + " sq ft" : ""].filter(Boolean).join(" · "))}</p>
              </div>
            </article>`,
          )
          .join("")}`
      : "";
  return `<section>
    <h2>Current market competition</h2>
    <p class="quiet">Asking prices are shown for context. They are not used as sold evidence.</p>
    ${group("Active listings", active)}
    ${group("Conditional listings", conditional)}
  </section>`;
}

function comparison(dto: CmaPresentationDto): string {
  if (dto.comparisonRows.length === 0 || dto.soldComps.length === 0) return "";
  const head = dto.soldComps
    .map((comp, index) => `<th>Sold ${index + 1}</th>`)
    .join("");
  const body = dto.comparisonRows
    .map(
      (row) =>
        `<tr><th>${esc(row.label)}</th><td>${esc(row.subject)}</td>${row.comps
          .map((value) => `<td>${esc(value)}</td>`)
          .join("")}</tr>`,
    )
    .join("");
  return `<section>
    <h2>Comparison</h2>
    <table>
      <thead><tr><th></th><th>Subject</th>${head}</tr></thead>
      <tbody>${body}</tbody>
    </table>
  </section>`;
}

function searchArea(dto: CmaPresentationDto): string {
  const text =
    dto.searchCriteria ??
    "Distances are measured from the subject. A licensed static map is not included with this report.";
  return `<section><h2>Search area</h2><p>${esc(text)}</p></section>`;
}

function closing(dto: CmaPresentationDto): string {
  const contacts = [
    dto.agent.phone,
    dto.agent.email,
    dto.agent.website,
    dto.brand.website,
  ].filter((value): value is string => Boolean(value?.trim()));
  return `<section class="closing">
    <h2>Conclusion</h2>
    <p class="recommend">${dto.recommendation.listPrice != null ? money(dto.recommendation.listPrice) : "Recommendation not set"}</p>
    ${dto.recommendation.note ? `<p>${esc(dto.recommendation.note)}</p>` : ""}
    ${dto.recommendation.narrative ? `<p>${esc(dto.recommendation.narrative)}</p>` : ""}
    <p>${esc(dto.disclaimer)}</p>
    <p class="quiet">${esc(dto.mlsDisclaimer)}</p>
    ${dto.brand.brokerageName ? `<p class="quiet">${esc(dto.brand.brokerageName)}</p>` : ""}
    <p>${esc(dto.agent.name)}${contacts.length ? ` · ${esc(contacts.join(" · "))}` : ""}</p>
    <p class="credit">${esc(dto.platformCredit)}</p>
  </section>`;
}

function documentCss(dto: CmaPresentationDto): string {
  const palette = reportPalette(dto.brand.primaryColor, dto.brand.secondaryColor);
  return `@page {
      size: letter portrait;
      margin: 14mm 14mm 16mm;
      @bottom-left { content: string(reportBrand); font-family: Helvetica, Arial, sans-serif; font-size: 8.5pt; color: #57534e; }
      @bottom-right { content: counter(page); font-family: Helvetica, Arial, sans-serif; font-size: 8.5pt; color: #57534e; }
    }
    * { box-sizing: border-box; }
    html, body { margin: 0; padding: 0; background: ${palette.paper}; color: ${palette.ink}; }
    body { font-family: Helvetica, Arial, sans-serif; font-size: 11pt; line-height: 1.45; }
    h1, h2, h3, .recommend, .business { font-family: Georgia, "Times New Roman", serif; font-weight: 500; }
    h1, .business, h3 { overflow-wrap: anywhere; }
    h1 { margin: 0 0 8px; font-size: 26pt; line-height: 1.15; }
    h2 { margin: 0 0 10px; font-size: 16pt; }
    h3 { margin: 0 0 4px; font-size: 12pt; }
    p { margin: 0 0 8px; }
    section { margin: 0 0 22px; }
    .business { string-set: reportBrand content(); }
    .cover.has-photo { break-after: page; }
    h2, h3 { break-after: avoid; }
    article, tr, .card { break-inside: avoid; }
    .brand-row, .agent-row { display: flex; gap: 14px; align-items: center; }
    .logo, .broker-logo { max-width: 180px; max-height: 58px; width: auto; height: auto; object-fit: contain; }
    .portrait { width: 64px; height: 64px; object-fit: cover; border-radius: 50%; }
    .business { margin: 0; font-size: 14pt; }
    .kicker { margin: 18px 0 4px; letter-spacing: 0.14em; text-transform: uppercase; font-size: 9pt; font-family: Helvetica, Arial, sans-serif; }
    .cover-photo, .gallery-photo, .comp-photo { width: 100%; object-fit: cover; }
    .cover-photo { height: 280px; margin: 14px 0; }
    .gallery { display: grid; grid-template-columns: 1fr 1fr; gap: 8px; margin-top: 10px; }
    .gallery-photo { height: 140px; }
    .comp-photo { height: 150px; }
    .cover-summary, .card { background: ${palette.tint}; }
    .cover-summary { padding: 16px; margin: 14px 0; }
    .card { display: grid; grid-template-columns: 190px 1fr; gap: 12px; padding: 10px; margin: 0 0 10px; }
    .card.compact { grid-template-columns: 1fr; }
    .recommend-label { margin: 0; font-size: 9pt; letter-spacing: 0.08em; text-transform: uppercase; color: ${palette.muted}; }
    .recommend { margin: 0 0 8px; font-size: 28pt; color: ${palette.accent}; }
    .quiet, .range-caption { color: ${palette.muted}; font-size: 9.5pt; }
    .sold-price { font-size: 14pt; margin: 0 0 4px; }
    .sold-price span, .asking { color: ${palette.muted}; font-size: 10pt; }
    .asking { margin: 0 0 6px; }
    .specs { display: flex; flex-wrap: wrap; gap: 6px 14px; list-style: none; margin: 8px 0; padding: 0; }
    .specs li { min-width: 72px; }
    .specs span { display: block; color: ${palette.muted}; font-size: 8.5pt; letter-spacing: 0.04em; text-transform: uppercase; }
    .stats { display: grid; grid-template-columns: 1fr 1fr; gap: 8px 18px; margin: 12px 0; }
    .stats div { border-top: 1px solid ${palette.line}; padding-top: 6px; }
    .stats dt { color: ${palette.muted}; font-size: 8.5pt; letter-spacing: 0.04em; text-transform: uppercase; }
    .stats dd { margin: 2px 0 0; font-size: 12pt; }
    .range-track { position: relative; height: 8px; margin: 12px 0 4px; background: ${palette.line}; }
    .range-track b { position: absolute; top: 0; bottom: 0; background: ${palette.accent}; }
    .marker { position: absolute; top: -4px; width: 2px; height: 16px; background: ${palette.ink}; }
    table { width: 100%; border-collapse: collapse; font-size: 9pt; }
    th, td { border-bottom: 1px solid ${palette.line}; padding: 5px 6px; text-align: left; vertical-align: top; }
    thead { display: table-header-group; }
    .credit { margin-top: 18px; color: ${palette.muted}; font-size: 8.5pt; }
    .lead { font-size: 12pt; }
    @media print { .no-print { display: none; } }`;
}

export function renderCmaPrintHtml(
  dto: CmaPresentationDto,
  options?: { fragment?: boolean },
): string {
  const palette = reportPalette(dto.brand.primaryColor, dto.brand.secondaryColor);
  const body = `${cover(dto, palette.accent)}
    ${valuation(dto)}
    ${subjectSection(dto)}
    <section><h2>Selected sold comparables</h2>${
      dto.soldComps.length
        ? dto.soldComps.map((comp) => soldCard(comp)).join("")
        : `<p>No sold comparables were selected. No automated valuation is shown.</p>`
    }</section>
    ${competition(dto)}
    ${comparison(dto)}
    ${searchArea(dto)}
    ${closing(dto)}`;
  const css = documentCss(dto);
  if (options?.fragment) {
    return `<style>${css}</style><main class="report">${body}</main>`;
  }
  return `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8" /><title>${esc(dto.subject.addressLine)} — Comparative Market Analysis</title><style>${css}</style></head><body><main class="report">${body}</main></body></html>`;
}
