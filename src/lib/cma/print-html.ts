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

function notice(dto: CmaPresentationDto): string {
  if (!dto.photoNotice) return "";
  return `<p class="notice">${esc(dto.photoNotice)}</p>`;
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
  const width = Math.max(place(analysis.indicatedHigh) - left, 2);
  const marker =
    recommended != null
      ? `<i class="marker" style="left:${place(recommended).toFixed(2)}%"></i>`
      : "";
  return `<div class="range">
    <div class="range-track"><b style="left:${left.toFixed(2)}%;width:${width.toFixed(2)}%"></b>${marker}</div>
    <div class="range-ends"><span>${esc(money(analysis.indicatedLow))}</span><span>Indicated range</span><span>${esc(money(analysis.indicatedHigh))}</span></div>
    <p class="range-caption">The bar is the system-supported indicated range. The mark is the recommended listing price.</p>
  </div>`;
}

function cover(dto: CmaPresentationDto, paletteAccent: string): string {
  const subject = dto.subject;
  const address = [subject.addressLine, subject.unitNumber, subject.city]
    .filter(Boolean)
    .join(", ");
  const logo = photo(dto.brand.logoUrl, "", "logo");
  const portrait = photo(dto.agent.photoUrl, "", "portrait");
  const coverPhoto = photo(subject.photoUrl, address, "cover-photo");
  const contacts = [dto.agent.phone, dto.agent.email, dto.agent.website].filter(
    (value): value is string => Boolean(value?.trim()),
  );
  const brokerage = [dto.brand.brokerageName, dto.brand.website].filter(
    (value): value is string => Boolean(value?.trim()),
  );
  const client = dto.preparedForName
    ? `<p class="client">Prepared for ${esc(dto.preparedForName)}</p>`
    : "";
  const identity = `<div class="brand-row">${logo}<div><p class="business">${esc(dto.brand.displayName)}</p>${brokerage.length ? `<p class="quiet">${esc(brokerage.join(" · "))}</p>` : ""}</div></div>`;
  const agent = `<div class="agent-row">${portrait}<div><p class="agent-name">${esc(dto.agent.name)}</p>${dto.agent.designation ? `<p class="quiet">${esc(dto.agent.designation)}</p>` : ""}${contacts.length ? `<p class="quiet">${esc(contacts.join(" · "))}</p>` : ""}<p class="quiet">${esc(dto.preparedAt)}</p></div></div>`;
  if (!coverPhoto) {
    return `<section class="cover">
      ${identity}
      <p class="kicker" style="color:${paletteAccent}">Comparative Market Analysis</p>
      <h1>${esc(address)}</h1>
      ${client}
      <div class="cover-summary">${specs([
        { label: "Type", value: subject.propertyType },
        { label: "Beds", value: subject.beds == null ? null : String(subject.beds) },
        { label: "Baths", value: subject.baths == null ? null : String(subject.baths) },
        {
          label: "Interior",
          value: subject.sqft == null ? null : `${subject.sqft.toLocaleString("en-CA")} sq ft`,
        },
      ])}</div>
      ${agent}
    </section>`;
  }
  return `<section class="cover has-photo">
    ${identity}
    <p class="kicker" style="color:${paletteAccent}">Comparative Market Analysis</p>
    <figure class="hero">
      ${coverPhoto}
      <figcaption>
        <h1>${esc(address)}</h1>
        ${client}
      </figcaption>
    </figure>
    ${agent}
    ${notice(dto)}
  </section>`;
}

function valuation(dto: CmaPresentationDto): string {
  const analysis = dto.analysis;
  if (!analysis) return "";
  const recommended = dto.recommendation.listPrice;
  const limited = analysis.confidence === "LIMITED" || analysis.confidence === "INSUFFICIENT";
  const figures: Array<{ label: string; value: string }> = [
    { label: "Actual median sold", value: money(analysis.medianSoldPrice) },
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
  return `<section class="valuation">
    <h2>Valuation summary</h2>
    <div class="price-card">
      <p class="recommend-label">Recommended listing price</p>
      <p class="recommend">${recommended != null ? money(recommended) : "Not set"}</p>
      ${dto.recommendation.note ? `<p class="lead">${esc(dto.recommendation.note)}</p>` : ""}
      <p class="badge">${limited ? "Limited evidence" : esc(analysis.confidence)}</p>
    </div>
    <p class="quiet">System-supported indicated range ${esc(indicated)}. ${limited ? "This range is illustrative. The sold evidence is limited." : "Asking prices are not part of the sold calculation."}</p>
    ${rangeBar(dto)}
    <dl class="stats">${figures
      .map(
        (item) =>
          `<div><dt>${esc(item.label)}</dt><dd>${esc(item.value)}</dd></div>`,
      )
      .join("")}</dl>
    ${dto.searchCriteria ? `<p class="quiet criteria">${esc(dto.searchCriteria)}</p>` : ""}
  </section>`;
}

function subjectSection(dto: CmaPresentationDto): string {
  const extra = dto.subject.photos.slice(dto.subject.photoUrl ? 1 : 0);
  const gallery = extra.length
    ? `<div class="gallery">${extra
        .map((url) => photo(url, "", "gallery-photo"))
        .join("")}</div>`
    : "";
  return `<section class="subject${gallery ? " has-gallery" : ""}">
    <h2>Subject property</h2>
    ${specs(
      dto.subject.fields.map((field) => ({
        label: field.label,
        value: field.value,
      })),
    )}
    ${gallery}
    ${gallery ? notice(dto) : ""}
  </section>`;
}

function propertyCard(comp: CmaPresentationComp, kind: "sold" | "asking"): string {
  const image = photo(comp.photoUrl, "", "comp-photo");
  const adjustment =
    kind === "sold" &&
    comp.adjustmentAmount != null &&
    (comp.adjustmentReason?.trim().length ?? 0) >= 3
      ? `<div class="adjust">
          <p><span>Adjustment</span><strong>${esc(signedMoney(comp.adjustmentAmount))}</strong></p>
          <p class="quiet">${esc(comp.adjustmentReason)}</p>
          <p class="adjusted"><span>Adjusted price</span><strong>${esc(money(comp.adjustedPrice))}</strong></p>
        </div>`
      : "";
  const price =
    kind === "sold"
      ? `<p class="sold-price">${esc(money(comp.soldPrice))} <span>Sold${comp.soldAt ? ` ${esc(comp.soldAt.slice(0, 10))}` : ""}</span></p>`
      : `<p class="asking-price">${esc(money(comp.listPrice))} <span>Asking price</span></p>`;
  return `<article class="card ${image ? "" : "compact"}">
    ${image || `<p class="quiet fallback">Photo unavailable</p>`}
    <div class="card-copy">
      <h3>${esc([comp.addressLine, comp.city].filter(Boolean).join(", "))}</h3>
      ${price}
      ${kind === "sold" && comp.listPrice > 0 ? `<p class="asking">Original asking ${esc(money(comp.listPrice))}</p>` : ""}
      ${specs([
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
      ? `<div class="group"><h3>${esc(title)}</h3>${comps
          .map((comp) => propertyCard(comp, "asking"))
          .join("")}</div>`
      : "";
  return `<section class="competition">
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
    .map((row) => {
      const emphasis =
        row.label === "Sold price" ||
        row.label === "Adjusted price" ||
        row.label === "Asking price";
      return `<tr class="${emphasis ? "emphasis" : ""}"><th>${esc(row.label)}</th><td>${esc(row.subject)}</td>${row.comps
        .map((value) => `<td>${esc(value)}</td>`)
        .join("")}</tr>`;
    })
    .join("");
  return `<section class="comparison">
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
  return `<section class="search-area"><h2>Search area</h2><p>${esc(text)}</p></section>`;
}

function closing(dto: CmaPresentationDto): string {
  const contacts = [
    dto.agent.phone,
    dto.agent.email,
    dto.agent.website,
    dto.brand.website,
  ].filter((value): value is string => Boolean(value?.trim()));
  return `<section class="closing">
    <div class="lead-in">
      <h2>Conclusion</h2>
      <p class="recommend">${dto.recommendation.listPrice != null ? money(dto.recommendation.listPrice) : "Recommendation not set"}</p>
      ${dto.recommendation.note ? `<p class="lead">${esc(dto.recommendation.note)}</p>` : ""}
    </div>
    ${dto.recommendation.narrative ? `<p>${esc(dto.recommendation.narrative)}</p>` : ""}
    <p class="disclaimer">${esc(dto.disclaimer)}</p>
    <p class="quiet">${esc(dto.mlsDisclaimer)}</p>
    ${dto.brand.brokerageName ? `<p class="quiet">${esc(dto.brand.brokerageName)}</p>` : ""}
    <p class="agent-close">${esc(dto.agent.name)}${contacts.length ? ` · ${esc(contacts.join(" · "))}` : ""}</p>
    <p class="credit">${esc(dto.platformCredit)}</p>
  </section>`;
}

function soldSection(dto: CmaPresentationDto): string {
  if (dto.soldComps.length === 0) {
    return `<section class="solds"><div class="lead-in"><h2>Selected sold comparables</h2><p>No sold comparables were selected. No automated valuation is shown.</p></div></section>`;
  }
  const [first, ...rest] = dto.soldComps;
  return `<section class="solds">
    <div class="lead-in"><h2>Selected sold comparables</h2>${propertyCard(first!, "sold")}</div>
    ${rest.map((comp) => propertyCard(comp, "sold")).join("")}
  </section>`;
}

function documentCss(dto: CmaPresentationDto): string {
  const palette = reportPalette(dto.brand.primaryColor, dto.brand.secondaryColor);
  return `@page {
      size: letter portrait;
      margin: 16mm 14mm 16mm;
      @top-left { content: element(reportBrand); font-family: Helvetica, Arial, sans-serif; font-size: 8.5pt; color: #57534e; }
      @top-right { content: "Comparative Market Analysis"; font-family: Helvetica, Arial, sans-serif; font-size: 8pt; letter-spacing: 0.06em; color: #57534e; }
      @bottom-left { content: element(reportBrand); font-family: Helvetica, Arial, sans-serif; font-size: 8.5pt; color: #57534e; }
      @bottom-right { content: counter(page); font-family: Helvetica, Arial, sans-serif; font-size: 8.5pt; color: #57534e; }
    }
    @page:first {
      margin-top: 12mm;
      @top-left { content: none; }
      @top-right { content: none; }
    }
    * { box-sizing: border-box; }
    html, body { margin: 0; padding: 0; background: ${palette.paper}; color: ${palette.ink}; }
    body { font-family: Helvetica, Arial, sans-serif; font-size: 10.5pt; line-height: 1.4; }
    h1, h2, h3, .recommend, .business, .sold-price, .asking-price, .adjusted strong { font-family: Georgia, "Times New Roman", serif; font-weight: 500; }
    h1, .business, h3 { overflow-wrap: anywhere; }
    h1 { margin: 0; font-size: 26pt; line-height: 1.08; }
    h2 { margin: 0 0 12px; padding-bottom: 6px; border-bottom: 1px solid ${palette.line}; font-size: 18pt; }
    h3 { margin: 0 0 4px; font-size: 13pt; }
    p { margin: 0 0 8px; }
    section { margin: 0 0 18px; }
    .running-brand { position: running(reportBrand); font-family: Helvetica, Arial, sans-serif; font-size: 8.5pt; color: #57534e; }
    .business { margin: 0; font-size: 15pt; }
    .cover.has-photo { break-after: page; }
    .illustrated .valuation, .illustrated .subject.has-gallery { break-after: page; }
    .lead-in, .competition, .group, article, tr, .card { break-inside: avoid; }
    h2, h3 { break-after: avoid; }
    .brand-row, .agent-row { display: flex; gap: 14px; align-items: center; }
    .logo { max-width: 168px; max-height: 52px; width: auto; height: auto; object-fit: contain; }
    .portrait { width: 72px; height: 72px; object-fit: cover; border-radius: 50%; }
    .kicker { margin: 14px 0 8px; letter-spacing: 0.16em; text-transform: uppercase; font-size: 8.5pt; font-family: Helvetica, Arial, sans-serif; }
    .hero { position: relative; margin: 0 0 16px; }
    .cover-photo { display: block; width: 100%; height: 5.05in; object-fit: cover; }
    .hero figcaption { position: absolute; left: 0; right: 0; bottom: 0; margin: 0; padding: 36px 18px 16px; color: #fff; background: linear-gradient(transparent, rgba(28,25,23,0.78)); }
    .hero h1, .hero .client { color: #fff; }
    .hero .client { margin: 6px 0 0; font-size: 11pt; }
    .gallery { display: grid; grid-template-columns: 1fr 1fr; gap: 8px; margin-top: 8px; }
    .gallery-photo { width: 100%; height: 2.15in; object-fit: cover; }
    .cover-summary { background: ${palette.tint}; padding: 16px 16px 8px; margin: 8px 0 16px; }
    .card { display: grid; grid-template-columns: 2.25in 1fr; gap: 0; margin: 0 0 12px; border: 1px solid ${palette.line}; background: #fff; }
    .card.compact { grid-template-columns: 1fr; }
    .comp-photo { width: 100%; height: 100%; min-height: 2.15in; object-fit: cover; display: block; }
    .card-copy { padding: 10px 12px 8px; }
    .fallback { margin: 0; padding: 12px; }
    .price-card { background: ${palette.tint}; border-left: 5px solid ${palette.accent}; padding: 16px 18px 12px; margin: 0 0 14px; }
    .recommend-label, .badge { margin: 0; font-size: 8pt; letter-spacing: 0.12em; text-transform: uppercase; color: ${palette.muted}; font-family: Helvetica, Arial, sans-serif; }
    .recommend { margin: 2px 0 6px; font-size: 34pt; line-height: 1; color: ${palette.accent}; }
    .badge { display: inline-block; margin-top: 4px; }
    .quiet, .range-caption, .notice { color: ${palette.muted}; font-size: 9pt; }
    .notice { margin-top: 8px; }
    .sold-price, .asking-price { font-size: 18pt; line-height: 1.1; margin: 0 0 2px; }
    .sold-price span, .asking-price span, .asking { color: ${palette.muted}; font-size: 9.5pt; font-family: Helvetica, Arial, sans-serif; }
    .asking { margin: 0 0 4px; }
    .adjust { margin-top: 6px; padding-top: 6px; border-top: 1px solid ${palette.line}; }
    .adjust p { margin: 0 0 2px; }
    .adjust span, .adjusted span { display: block; color: ${palette.muted}; font-size: 8pt; letter-spacing: 0.06em; text-transform: uppercase; font-family: Helvetica, Arial, sans-serif; }
    .adjusted strong { font-size: 14pt; color: ${palette.accent}; }
    .specs { display: flex; flex-wrap: wrap; gap: 8px 16px; list-style: none; margin: 8px 0; padding: 0; }
    .specs span { display: block; color: ${palette.muted}; font-size: 7.5pt; letter-spacing: 0.06em; text-transform: uppercase; }
    .stats { display: grid; grid-template-columns: 1fr 1fr; gap: 8px; margin: 12px 0; }
    .stats div { background: ${palette.tint}; padding: 8px 10px; }
    .stats dt { color: ${palette.muted}; font-size: 7.5pt; letter-spacing: 0.06em; text-transform: uppercase; }
    .stats dd { margin: 2px 0 0; font-size: 12.5pt; }
    .range-track { position: relative; height: 14px; margin: 10px 0 4px; background: ${palette.line}; }
    .range-track b { position: absolute; top: 0; bottom: 0; background: ${palette.accent}; }
    .marker { position: absolute; top: -3px; width: 2px; height: 20px; background: ${palette.ink}; }
    .range-ends { display: flex; justify-content: space-between; color: ${palette.muted}; font-size: 8.5pt; }
    .criteria { margin-top: 8px; }
    table { width: 100%; border-collapse: collapse; font-size: 9pt; }
    th, td { border-bottom: 1px solid ${palette.line}; padding: 6px 7px; text-align: left; vertical-align: top; }
    thead { display: table-header-group; }
    thead th { background: ${palette.tint}; color: ${palette.accent}; font-size: 7.5pt; letter-spacing: 0.05em; text-transform: uppercase; }
    tbody th { color: ${palette.muted}; font-weight: 600; }
    tr.emphasis td { font-family: Georgia, "Times New Roman", serif; font-size: 11pt; }
    .disclaimer { margin-top: 8px; }
    .credit { margin-top: 16px; color: ${palette.muted}; font-size: 8pt; }
    .lead { font-size: 11.5pt; }
    .closing p { margin-bottom: 4px; }
    .agent-close, .credit, .closing .quiet { break-before: avoid; }
    .agent-close { margin-top: 6px; }
    @media print { .no-print { display: none; } }`;
}

export function renderCmaPrintHtml(
  dto: CmaPresentationDto,
  options?: { fragment?: boolean },
): string {
  const palette = reportPalette(dto.brand.primaryColor, dto.brand.secondaryColor);
  const illustrated = dto.subject.photoUrl ? " illustrated" : "";
  const body = `<span class="running-brand">${esc(dto.brand.displayName)}</span>${cover(dto, palette.accent)}
    ${valuation(dto)}
    ${subjectSection(dto)}
    ${soldSection(dto)}
    ${competition(dto)}
    ${comparison(dto)}
    ${searchArea(dto)}
    ${closing(dto)}`;
  const css = documentCss(dto);
  if (options?.fragment) {
    return `<style>${css}</style><main class="report${illustrated}">${body}</main>`;
  }
  return `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8" /><title>${esc(dto.subject.addressLine)} — Comparative Market Analysis</title><style>${css}</style></head><body><main class="report${illustrated}">${body}</main></body></html>`;
}
