/**
 * Universal Letter CMA. One document for the public page, print, and PDF.
 * Brand colour, logo, and agent details come from the presentation DTO.
 */

import { MLS_DISCLAIMER_TEXT } from "@/lib/compliance/mls-disclaimer-text";
import { formatPrice } from "@/lib/listings/constants";
import {
  CMA_MARKET_DISCLAIMER,
  type CmaPresentationComp,
  type CmaPresentationDto,
} from "@/lib/cma/presentation";
import { reportPalette } from "@/lib/cma/report-theme";
import { CMA_REPORT_FONT_FACES } from "@/lib/cma/report-font-faces";
import {
  displayAddress,
  lotMeasurementLabel,
  shownDistanceKm,
} from "@/lib/cma/report-copy";
import {
  rangeChartPlacement,
  recommendationRangeRelationship,
} from "@/lib/cma/valuation";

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

type SpecIconName =
  | "bed"
  | "bath"
  | "area"
  | "park"
  | "lot"
  | "garage"
  | "home"
  | "year"
  | "fee";

function specIconName(label: string): SpecIconName | null {
  const key = label.toLowerCase();
  if (key.includes("bed")) return "bed";
  if (key.includes("bath")) return "bath";
  if (
    key.includes("sqft") ||
    key.includes("living") ||
    key.includes("interior") ||
    key.includes("area")
  ) {
    return "area";
  }
  if (key.includes("park")) return "park";
  if (key.includes("garage")) return "garage";
  if (key.includes("lot")) return "lot";
  if (key.includes("year") || key.includes("built")) return "year";
  if (key.includes("type")) return "home";
  if (key.includes("fee") || key.includes("tax")) return "fee";
  return null;
}

function specIcon(name: SpecIconName): string {
  const body = specIconBody(name);
  return `<svg class="spec-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${body}</svg>`;
}

function specIconBody(name: SpecIconName): string {
  switch (name) {
    case "bed":
      return `<path d="M3 18v-6a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2v6"/><path d="M3 14h18"/><path d="M6 10V8a2 2 0 0 1 2-2h2"/><path d="M3 18v2M21 18v2"/>`;
    case "bath":
      return `<path d="M4 12h16"/><path d="M6 12v2.5A3.5 3.5 0 0 0 9.5 18h5A3.5 3.5 0 0 0 18 14.5V12"/><path d="M8 12V7.5A2.5 2.5 0 0 1 10.5 5H12"/><path d="M9 18v2M15 18v2"/>`;
    case "area":
      return `<path d="M4 9V4h5"/><path d="M15 4h5v5"/><path d="M20 15v5h-5"/><path d="M9 20H4v-5"/>`;
    case "park":
      return `<path d="M5 16h14"/><path d="M7 16l1.4-4h7.2L17 16"/><path d="M6 16v2M18 16v2"/><circle cx="8" cy="18" r="1.2"/><circle cx="16" cy="18" r="1.2"/>`;
    case "lot":
      return `<path d="M4 5h16v14H4z"/><path d="M4 12h16"/><path d="M12 5v14"/>`;
    case "garage":
      return `<path d="M3 11.5 12 4l9 7.5"/><path d="M6 10.5V20h12v-9.5"/><path d="M9 20v-6h6v6"/>`;
    case "home":
      return `<path d="M4 11.5 12 4l8 7.5"/><path d="M6 10.2V20h12v-9.8"/>`;
    case "year":
      return `<path d="M5 5h14v15H5z"/><path d="M5 9h14"/><path d="M8 3v4M16 3v4"/>`;
    case "fee":
      return `<path d="M12 3v18"/><path d="M16 7.2c0-1.6-1.8-2.7-4-2.7S8 5.6 8 7.2s1.8 2.6 4 2.6 4 1 4 2.6-1.8 2.7-4 2.7-4-1.1-4-2.7"/>`;
    default: {
      const exhaustive: never = name;
      return exhaustive;
    }
  }
}

function specs(
  items: Array<{ label: string; value: string | null }>,
  mode: "inline" | "tiles" = "inline",
): string {
  const visible = items.filter((item) => item.value);
  if (visible.length === 0) return "";
  return `<ul class="specs${mode === "tiles" ? " tiles" : ""}">${visible
    .map((item) => {
      const iconName = mode === "tiles" ? specIconName(item.label) : null;
      const icon = iconName ? specIcon(iconName) : "";
      return `<li>${icon}<span class="spec-copy"><span>${esc(item.label)}</span><strong>${esc(item.value)}</strong></span></li>`;
    })
    .join("")}</ul>`;
}

function brandLockup(dto: CmaPresentationDto): string {
  const logo = photo(dto.brand.logoUrl, "", "logo");
  const brokerage = [dto.brand.brokerageName, dto.brand.website].filter(
    (value): value is string => Boolean(value?.trim()),
  );
  return `<div class="brand-row">${logo}<div><p class="business">${esc(dto.brand.displayName)}</p>${brokerage.length ? `<p class="quiet">${esc(brokerage.join(" · "))}</p>` : ""}</div></div>`;
}

function agentIdentity(dto: CmaPresentationDto, extra = ""): string {
  const portrait = photo(dto.agent.photoUrl, "", "portrait");
  const contacts = [dto.agent.phone, dto.agent.email, dto.agent.website].filter(
    (value): value is string => Boolean(value?.trim()),
  );
  return `<div class="agent-row">${portrait}<div><p class="agent-name">${esc(dto.agent.name)}</p>${dto.agent.designation ? `<p class="designation">${esc(dto.agent.designation)}</p>` : ""}${contacts.map((item) => `<p class="contact">${esc(item)}</p>`).join("")}${extra}</div></div>`;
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
  const placed = rangeChartPlacement({
    indicatedLow: analysis.indicatedLow,
    indicatedHigh: analysis.indicatedHigh,
    recommended,
    extras: [
      analysis.actualLow,
      analysis.actualHigh,
      analysis.adjustedLow,
      analysis.adjustedHigh,
    ],
  });
  if (!placed) return "";
  const left = placed.indicatedLeft;
  const right = placed.indicatedRight;
  const width = Math.max(right - left, 2);
  const mid = left + width / 2;
  const mark = placed.marker;
  const marker =
    mark == null
      ? ""
      : `<i class="marker" style="left:${mark.toFixed(2)}%"></i>`;
  const recommendLine =
    mark == null
      ? ""
      : `<p class="range-recommend">${esc(money(recommended))}</p>`;
  const midLabel =
    width > 36
      ? `<span class="range-label mid" style="left:${mid.toFixed(2)}%">Indicated range</span>`
      : "";
  const relationship =
    recommendationRangeRelationship(
      recommended,
      analysis.indicatedLow,
      analysis.indicatedHigh,
    ) ?? "The bar is the system-supported indicated range.";
  return `<div class="range">
    ${recommendLine}
    <div class="range-track"><b style="left:${left.toFixed(2)}%;width:${width.toFixed(2)}%"></b>${marker}</div>
    <div class="range-scale">
      <span class="range-label lo" style="left:${left.toFixed(2)}%">${esc(money(analysis.indicatedLow))}</span>
      ${midLabel}
      <span class="range-label hi" style="left:${right.toFixed(2)}%">${esc(money(analysis.indicatedHigh))}</span>
    </div>
    <p class="range-caption">The bar is the system-supported indicated range. ${esc(relationship)}</p>
  </div>`;
}

function coverSummary(dto: CmaPresentationDto): string {
  const subject = dto.subject;
  return `<div class="cover-summary">${specs([
    { label: "Type", value: subject.propertyType },
    { label: "Beds", value: subject.beds == null ? null : String(subject.beds) },
    { label: "Baths", value: subject.baths == null ? null : String(subject.baths) },
    {
      label: "Interior",
      value: subject.sqft == null ? null : `${subject.sqft.toLocaleString("en-CA")} sq ft`,
    },
  ])}</div>`;
}

function cover(dto: CmaPresentationDto): string {
  const subject = dto.subject;
  const address = displayAddress(subject);
  const coverPhoto = photo(subject.photoUrl, address, "cover-photo");
  const client = dto.preparedForName
    ? `<p class="client">Prepared for ${esc(dto.preparedForName)}</p>`
    : "";
  const identity = brandLockup(dto);
  const testBanner = dto.testDocument
    ? `<p class="quiet">Test document. Synthetic listing data. Not for client delivery.</p>`
    : "";
  const agent = `<div class="agent-block">${agentIdentity(
    dto,
    `<p class="quiet">${esc(dto.preparedAt)}</p>`,
  )}</div>`;
  const textCover = `<h2 class="address">${esc(address)}</h2>${client}${coverSummary(dto)}`;
  if (!coverPhoto) {
    return `<section class="cover">
      ${identity}
      ${testBanner}
      <h1 class="report-title">Comparative Market Analysis</h1>
      ${textCover}
      ${agent}
    </section>`;
  }
  return `<section class="cover has-photo">
    ${identity}
    ${testBanner}
    <h1 class="report-title">Comparative Market Analysis</h1>
    <figure class="hero">
      ${coverPhoto}
      <figcaption>
        <p class="address">${esc(address)}</p>
        ${client}
      </figcaption>
    </figure>
    <div class="cover-fallback is-hidden">${textCover}</div>
    ${agent}
    ${notice(dto)}
  </section>`;
}

function valuation(dto: CmaPresentationDto): string {
  const analysis = dto.analysis;
  if (!analysis) return "";
  const recommended = dto.recommendation.listPrice;
  const limited = analysis.confidence === "LIMITED" || analysis.confidence === "INSUFFICIENT";
  const evidence =
    limited
      ? "Limited evidence"
      : analysis.confidence === "HIGH"
        ? "High"
        : analysis.confidence === "GOOD"
          ? "Good"
          : analysis.confidence === "INSUFFICIENT"
            ? "Insufficient"
            : analysis.confidence;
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
    { label: "Evidence", value: limited ? "Limited" : evidence },
  ];
  const indicated =
    analysis.indicatedLow != null && analysis.indicatedHigh != null
      ? `${money(analysis.indicatedLow)} – ${money(analysis.indicatedHigh)}`
      : "Not calculated";
  const metric = (item: { label: string; value: string }) =>
    `<div><dt>${esc(item.label)}</dt><dd>${esc(item.value)}</dd></div>`;
  return `<section class="valuation">
    <div class="lead-in">
      <h2>Valuation summary</h2>
      <div class="price-card">
        <p class="recommend-label">Recommended listing price</p>
        <p class="recommend">${recommended != null ? money(recommended) : "Not set"}</p>
        ${dto.recommendation.note ? `<p class="lead">${esc(dto.recommendation.note)}</p>` : ""}
        <p class="badge">${esc(evidence)}</p>
      </div>
    </div>
    <p class="quiet">System-supported indicated range ${esc(indicated)}. ${limited ? "This range is illustrative. The sold evidence is limited." : "Asking prices are not part of the sold calculation."}</p>
    ${rangeBar(dto)}
    <dl class="stats stats-primary">${figures.slice(0, 4).map(metric).join("")}</dl>
    <dl class="stats stats-secondary">${figures.slice(4).map(metric).join("")}</dl>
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
    <div class="lead-in">
    <h2>Subject property</h2>
    ${specs(
      dto.subject.fields.map((field) => ({
        label: field.label,
        value: field.value,
      })),
      "tiles",
    )}
    </div>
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
          <p class="adjust-amt"><span>Adjustment</span><strong>${esc(signedMoney(comp.adjustmentAmount))}</strong></p>
          <p class="quiet">${esc(comp.adjustmentReason)}</p>
          <p class="adjusted-price"><span>Adjusted price</span><strong>${esc(money(comp.adjustedPrice))}</strong></p>
        </div>`
      : "";
  const price =
    kind === "sold"
      ? `<p class="sold-price"><span class="price-kicker">Recorded sold price</span>${esc(money(comp.soldPrice))}</p>${comp.soldAt ? `<p class="sold-meta">Sold ${esc(comp.soldAt.slice(0, 10))}</p>` : ""}`
      : `<p class="asking-price"><span class="price-kicker">Asking price</span>${esc(money(comp.listPrice))}</p>`;
  return `<article class="card ${image ? "" : "compact"}">
    ${image ? `<div class="comp-media">${image}</div>` : ""}
    <div class="card-copy">
      <h3>${esc(displayAddress(comp))}</h3>
      ${image ? "" : `<p class="quiet photo-missing">Photo unavailable</p>`}
      ${comp.source === "AGENT" ? `<p class="quiet">Agent-provided. Not an MLS record.</p>` : ""}
      ${comp.brokerageName ? `<p class="quiet">Listing brokerage ${esc(comp.brokerageName)}</p>` : ""}
      ${price}
      ${kind === "sold" && comp.listPrice > 0 ? `<p class="asking">Original asking ${esc(money(comp.listPrice))}</p>` : ""}
      ${specs([
        { label: "Beds", value: comp.beds == null ? null : String(comp.beds) },
        { label: "Baths", value: comp.baths == null ? null : String(comp.baths) },
        {
          label: "Interior",
          value: comp.sqft != null ? `${comp.sqft.toLocaleString("en-CA")} sq ft` : null,
        },
        { label: "Lot", value: lotMeasurementLabel(comp.lotSizeArea, comp.lotSizeUnits) },
        {
          label: "Per sq ft",
          value: comp.pricePerSqft != null ? money(comp.pricePerSqft) : null,
        },
        {
          label: "Distance",
          value:
            comp.distanceKm != null && Number.isFinite(comp.distanceKm)
              ? `${shownDistanceKm(comp.distanceKm).toFixed(1)} km`
              : null,
        },
        {
          label: "Days on market",
          value: comp.daysOnMarket > 0 ? String(comp.daysOnMarket) : null,
        },
      ])}
      ${comp.matchExplanation ? `<p class="quiet">${esc(comp.matchExplanation)}</p>` : ""}
    </div>
    ${adjustment}
  </article>`;
}

function competition(dto: CmaPresentationDto): string {
  const active = dto.competitionComps.filter((comp) => comp.role === "ACTIVE");
  const conditional = dto.competitionComps.filter((comp) => comp.role === "CONDITIONAL");
  if (active.length + conditional.length === 0) return "";
  const firstGroup = active.length
    ? { title: "Active listings", comps: active }
    : { title: "Conditional listings", comps: conditional };
  const remainder = active.length ? conditional : [];
  const [first, ...rest] = firstGroup.comps;
  const cards = (comps: CmaPresentationComp[]) =>
    comps.map((comp) => propertyCard(comp, "asking")).join("");
  return `<section class="competition">
    <div class="lead-in">
      <h2>Current market competition</h2>
      <p class="quiet">Asking prices are shown for context. They are not used as sold evidence.</p>
      <h3>${esc(firstGroup.title)}</h3>
      ${propertyCard(first!, "asking")}
    </div>
    ${cards(rest)}
    ${
      remainder.length
        ? `<div class="group"><h3>Conditional listings</h3>${cards(remainder)}</div>`
        : ""
    }
  </section>`;
}

const COMPARISON_GROUP = 4;

function comparison(dto: CmaPresentationDto): string {
  if (dto.comparisonRows.length === 0 || dto.soldComps.length === 0) return "";
  const column = (kicker: string, identifier: string) =>
    `<th><span class="col-kicker">${esc(kicker)}</span><span class="col-id">${esc(identifier)}</span></th>`;
  const subjectLabel = displayAddress(dto.subject) || "Subject";
  const groups: string[] = [];
  for (let start = 0; start < dto.soldComps.length; start += COMPARISON_GROUP) {
    const slice = dto.soldComps.slice(start, start + COMPARISON_GROUP);
    const head = [
      column("Subject", subjectLabel),
      ...slice.map((comp, index) =>
        column(
          `Sold ${start + index + 1}`,
          displayAddress(comp) || `Sold ${start + index + 1}`,
        ),
      ),
    ].join("");
    const body = dto.comparisonRows
      .map((row) => {
        const rowClass =
          row.label === "Adjusted price"
            ? "adjusted"
            : row.label === "Sold price" || row.label === "Asking price"
              ? "emphasis"
              : "";
        const values = row.comps.slice(start, start + slice.length);
        return `<tr class="${rowClass}"><th>${esc(row.label)}</th><td>${esc(row.subject)}</td>${values
          .map((value) => `<td class="num">${esc(value)}</td>`)
          .join("")}</tr>`;
      })
      .join("");
    const from = start + 1;
    const to = start + slice.length;
    const homes =
      from === to ? `Sold home ${from}` : `Sold homes ${from}–${to}`;
    const rangeLabel =
      dto.soldComps.length > COMPARISON_GROUP
        ? `<p class="quiet">${homes} of ${dto.soldComps.length}. The subject column is repeated.</p>`
        : "";
    groups.push(`<section class="comparison">
      <table>
        <caption>
          <h2>Comparison</h2>
          ${rangeLabel}
        </caption>
        <thead><tr><th></th>${head}</tr></thead>
        <tbody>${body}</tbody>
      </table>
    </section>`);
  }
  return groups.join("");
}

function searchArea(dto: CmaPresentationDto): string {
  const text =
    dto.searchCriteria ??
    "Distances are measured from the subject. A licensed static map is not included with this report.";
  return `<section class="search-area"><div class="lead-in"><h2>Search area</h2><p>${esc(text)}</p></div></section>`;
}

function closing(dto: CmaPresentationDto): string {
  const recommended = dto.recommendation.listPrice;
  const limited =
    dto.analysis?.confidence === "LIMITED" ||
    dto.analysis?.confidence === "INSUFFICIENT";
  const limitation = limited
    ? "Evidence is limited. The indicated range is illustrative and this is not an appraisal."
    : dto.analysis
      ? "Asking prices are not part of the sold calculation."
      : "";
  return `<section class="closing">
    <div class="lead-in">
      <h2>Conclusion</h2>
      <div class="price-card">
        <p class="recommend-label">Recommended listing price</p>
        <p class="recommend">${recommended != null ? money(recommended) : "Recommendation not set"}</p>
        ${dto.recommendation.note ? `<p class="lead">${esc(dto.recommendation.note)}</p>` : ""}
        ${limitation ? `<p class="limitation">${esc(limitation)}</p>` : ""}
      </div>
    </div>
    ${dto.recommendation.narrative ? `<p>${esc(dto.recommendation.narrative)}</p>` : ""}
    <div class="close-foot">
      <div class="close-identity">
        ${brandLockup(dto)}
        ${agentIdentity(dto)}
      </div>
      <p class="disclaimer">${esc(CMA_MARKET_DISCLAIMER)}</p>
      <p class="quiet">${esc(MLS_DISCLAIMER_TEXT)}</p>
      <p class="credit">${esc(dto.platformCredit)}</p>
    </div>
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
  return `${CMA_REPORT_FONT_FACES}
    @page {
      size: letter portrait;
      margin: 0.5in;
      @top-left { content: "${esc(dto.brand.displayName)}"; font-family: Inter, sans-serif; font-size: 8.5pt; font-weight: 500; color: #57534e; }
      @top-right { content: "Comparative Market Analysis"; font-family: Inter, sans-serif; font-size: 8pt; font-weight: 500; letter-spacing: 0.06em; color: #57534e; }
      @bottom-left { content: "${esc(dto.brand.displayName)}"; font-family: Inter, sans-serif; font-size: 8.5pt; font-weight: 500; color: #57534e; }
      @bottom-right { content: counter(page); font-family: Inter, sans-serif; font-size: 8.5pt; font-weight: 500; color: #57534e; }
    }
    * { box-sizing: border-box; }
    html, body { margin: 0; padding: 0; background: ${palette.paper}; color: ${palette.ink}; }
    body { font-family: Inter, sans-serif; font-size: 10.5pt; font-weight: 400; line-height: 1.45; font-variant-numeric: lining-nums; }
    h1, h2, h3, .report-title, .address, .business, .agent-name { font-family: Manrope, sans-serif; font-weight: 600; }
    .recommend, .sold-price, .asking-price, .adjusted-price strong, .adjust-amt strong, .stats-primary dd, tr.emphasis td, tr.adjusted td { font-family: Inter, sans-serif; font-weight: 600; font-variant-numeric: lining-nums tabular-nums; }
    .specs.tiles strong, .col-id, .stats dd, td.num, .num { font-family: Inter, sans-serif; font-weight: 500; font-variant-numeric: lining-nums tabular-nums; }
    h1, .business, h3, .col-id { overflow-wrap: anywhere; }
    h2 { margin: 0 0 8px; padding-bottom: 4px; border-bottom: 1px solid ${palette.line}; font-size: 18pt; }
    h3 { margin: 0 0 4px; font-size: 13pt; }
    p { margin: 0 0 6px; }
    section { margin: 0 0 12px; }
    .business { margin: 0; font-size: 15pt; }
    .report-title { margin: 11px 0 10px; font-size: 22pt; line-height: 1.05; color: ${palette.ink}; }
    .address { margin: 0; font-size: 24pt; line-height: 1.08; }
    h2.address { border: 0; padding: 0; margin: 0 0 8px; }
    .lead-in, article, tr, .card, .closing, .close-identity, .close-foot, .price-card, .adjust, .range, .search-area, .stats div, .stats-secondary, caption, thead { break-inside: avoid; }
    h2, h3 { break-after: avoid; page-break-after: avoid; }
    h2 + *, h3 + * { break-before: avoid; page-break-before: avoid; }
    .is-hidden { display: none !important; }
    .brand-row, .agent-row { display: flex; gap: 14px; align-items: center; }
    .logo { max-width: 168px; max-height: 52px; width: auto; height: auto; object-fit: contain; background: transparent; }
    .portrait { width: 72px; height: 72px; object-fit: cover; object-position: center; border-radius: 50%; background: transparent; }
    .agent-name { margin: 0; font-size: 14pt; line-height: 1.15; }
    .designation { margin: 1px 0 0; color: ${palette.muted}; font-size: 10.5pt; }
    .contact { margin: 0; color: ${palette.ink}; font-size: 10.5pt; line-height: 1.35; }
    .agent-row .quiet { margin: 3px 0 0; }
    .agent-block { display: flex; align-items: center; margin-top: 10px; padding-top: 10px; border-top: 1px solid ${palette.line}; }
    .hero { position: relative; margin: 0 0 8px; }
    img { max-width: 100%; background: transparent; }
    .cover-photo { display: block; width: 100%; height: 4.15in; object-fit: cover; object-position: center center; background: transparent; }
    .hero figcaption { position: absolute; left: 0; right: 0; bottom: 0; margin: 0; padding: 36px 18px 16px; color: #fff; background: linear-gradient(transparent, rgba(28,25,23,0.78)); }
    .hero .address, .hero .client { color: #fff; }
    .hero .client { margin: 6px 0 0; font-size: 11pt; }
    .gallery { display: grid; grid-template-columns: 1fr 1fr; gap: 8px; margin-top: 8px; }
    .gallery-photo { width: 100%; height: 2.15in; object-fit: cover; }
    .cover-summary { background: ${palette.tint}; padding: 16px 16px 8px; margin: 8px 0 16px; }
    .card { display: grid; grid-template-columns: 2.15in 1fr; gap: 0; margin: 0 0 8px; border: 1px solid ${palette.line}; background: #fff; align-items: start; }
    .card .comp-media { grid-column: 1; grid-row: 1; }
    .card .card-copy { grid-column: 2; grid-row: 1; }
    .card .adjust { grid-column: 1 / -1; grid-row: 2; }
    .card.compact { grid-template-columns: 1fr; }
    .card.compact .comp-media { grid-column: 1; grid-row: 1; }
    .card.compact .card-copy { grid-column: 1; grid-row: 2; }
    .card.compact .adjust { grid-column: 1; grid-row: 3; }
    .comp-photo { width: 100%; height: 1.55in; object-fit: cover; object-position: center; display: block; background: transparent; }
    .card-copy { padding: 8px 12px; }
    .photo-missing { margin: 0 0 4px; }
    .price-card { background: ${palette.tint}; border-left: 5px solid ${palette.accent}; padding: 18px 20px 16px; margin: 0 0 16px; }
    .recommend-label, .badge, .price-kicker { margin: 0; font-size: 8pt; letter-spacing: 0.12em; text-transform: uppercase; color: ${palette.muted}; font-family: Inter, sans-serif; font-weight: 500; }
    .recommend { margin: 1px 0 8px; font-size: 42pt; line-height: 0.95; letter-spacing: -0.02em; color: ${palette.accent}; }
    .badge { display: inline-block; margin-top: 6px; }
    .price-kicker { display: block; margin: 0 0 2px; font-size: 7.5pt; letter-spacing: 0.08em; }
    .quiet, .range-caption, .notice, .sold-meta, .asking { color: ${palette.muted}; font-size: 9pt; }
    .notice { margin-top: 8px; }
    .sold-price, .asking-price { color: ${palette.ink}; line-height: 1; margin: 0 0 2px; }
    .sold-price { font-size: 20pt; }
    .asking-price { font-size: 18pt; }
    .sold-meta, .asking { margin: 0 0 6px; }
    .adjust { margin: 0; padding: 8px 14px 10px; border-top: 1px solid ${palette.line}; }
    .adjust p { margin: 0 0 2px; }
    .adjust-amt { display: flex; justify-content: space-between; align-items: baseline; gap: 8px; }
    .adjust span { color: ${palette.muted}; font-size: 8pt; letter-spacing: 0.06em; text-transform: uppercase; font-family: Inter, sans-serif; font-weight: 500; }
    .adjust-amt strong { font-size: 12.5pt; color: ${palette.ink}; }
    .adjusted-price { display: flex; justify-content: space-between; align-items: baseline; gap: 8px; margin: 8px 0 0; padding: 7px 8px; background: ${palette.tint}; border-left: 3px solid ${palette.accent}; }
    .adjusted-price span { color: ${palette.muted}; font-size: 8pt; letter-spacing: 0.06em; text-transform: uppercase; font-family: Inter, sans-serif; font-weight: 500; }
    .adjusted-price strong { font-size: 16pt; color: ${palette.accent}; }
    .specs { display: flex; flex-wrap: wrap; gap: 8px 16px; list-style: none; margin: 8px 0; padding: 0; }
    .specs span { display: block; color: ${palette.muted}; font-size: 7.5pt; letter-spacing: 0.06em; text-transform: uppercase; }
    .specs.tiles { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 0 18px; margin: 0 0 14px; }
    .specs.tiles li { display: flex; align-items: center; gap: 10px; min-width: 0; padding: 9px 0; border-bottom: 1px solid ${palette.line}; }
    .spec-icon { width: 22px; height: 22px; flex: none; color: ${palette.accent}; }
    .specs.tiles strong { display: block; font-size: 13pt; line-height: 1.1; color: ${palette.ink}; text-transform: none; letter-spacing: 0; }
    .stats { display: grid; gap: 10px; margin: 14px 0 0; }
    .stats-primary { grid-template-columns: 1fr 1fr; }
    .stats-secondary { grid-template-columns: 1fr 1fr; margin-top: 10px; }
    .stats div { background: ${palette.tint}; padding: 12px 14px; }
    .stats-secondary div { background: transparent; border-top: 2px solid ${palette.line}; padding: 8px 2px 0; }
    .stats dt { color: ${palette.muted}; font-size: 7.5pt; letter-spacing: 0.06em; text-transform: uppercase; }
    .stats dd { margin: 3px 0 0; font-size: 12.5pt; }
    .stats-primary dd { font-size: 16pt; line-height: 1.15; color: ${palette.ink}; }
    .stats-secondary dd { font-size: 13pt; }
    .range-recommend { margin: 0 0 4px; text-align: center; font-weight: 600; font-variant-numeric: lining-nums tabular-nums; }
    .range-track { position: relative; height: 16px; margin: 4px 0 0; background: ${palette.line}; }
    .range-track b { position: absolute; top: 0; bottom: 0; background: ${palette.accent}; }
    .marker { position: absolute; top: -4px; width: 2px; height: 24px; margin-left: -1px; background: ${palette.ink}; }
    .range-scale { position: relative; height: 16px; margin: 4px 0 2px; }
    .range-label { position: absolute; top: 0; white-space: nowrap; color: ${palette.ink}; font-size: 8.5pt; font-variant-numeric: lining-nums tabular-nums; }
    .range-label.hi { transform: translateX(-100%); }
    .range-label.mid { transform: translateX(-50%); color: ${palette.muted}; font-size: 8pt; }
    .criteria { margin-top: 10px; }
    table { width: 100%; border-collapse: collapse; font-size: 9.5pt; table-layout: fixed; }
    caption { caption-side: top; text-align: left; margin: 0 0 6px; break-after: avoid; page-break-after: avoid; }
    caption h2 { break-after: avoid; }
    th, td { border-bottom: 1px solid ${palette.line}; padding: 6px 7px; text-align: left; vertical-align: top; overflow-wrap: anywhere; }
    thead { display: table-header-group; }
    thead th { background: ${palette.tint}; color: ${palette.accent}; font-size: 7.5pt; letter-spacing: 0; text-transform: none; vertical-align: bottom; }
    .col-kicker { display: block; letter-spacing: 0.06em; text-transform: uppercase; color: ${palette.accent}; }
    .col-id { display: block; margin-top: 2px; font-size: 8pt; line-height: 1.25; font-weight: 600; color: ${palette.ink}; text-transform: none; }
    tbody th { color: ${palette.muted}; font-weight: 600; }
    tr.emphasis td { font-size: 11pt; }
    tr.adjusted th, tr.adjusted td { background-color: ${palette.tint}; background-image: linear-gradient(${palette.accent}, ${palette.accent}); background-size: 100% 3px; background-repeat: no-repeat; background-position: left bottom; }
    tr.adjusted td { color: ${palette.accent}; font-size: 12pt; }
    .disclaimer { margin-top: 8px; }
    .credit { margin-top: 14px; color: ${palette.muted}; font-size: 8pt; }
    .lead { font-size: 11.5pt; }
    .limitation { margin: 8px 0 0; font-size: 10.5pt; color: ${palette.ink}; }
    .close-identity { display: flex; justify-content: space-between; align-items: center; gap: 22px; margin: 2px 0 12px; padding: 12px 0; border-top: 1px solid ${palette.line}; border-bottom: 1px solid ${palette.line}; }
    .closing .recommend { margin-bottom: 6px; }
    .credit, .closing .quiet { break-before: avoid; }
    .range { max-width: 100%; }
    @media screen {
      html, body { background: #e7e5e4; }
      body { padding: 32px 16px 64px; }
      .sheet {
        width: 8.5in;
        max-width: 100%;
        margin: 0 auto;
        background: #fff;
        box-shadow: 0 16px 40px rgba(28, 25, 23, 0.18);
        padding: 0.5in;
      }
    }
    @media print {
      html, body { background: #fff; }
      body { padding: 0; }
      .sheet { width: auto; max-width: none; margin: 0; padding: 0; box-shadow: none; background: #fff; }
      .no-print { display: none; }
    }`;
}

function imageGuardScript(): string {
  return `<script>(function(){
    function drop(img){
      if(img.classList.contains("cover-photo")){
        var cover=img.closest(".cover");
        var hero=img.closest(".hero");
        if(hero) hero.remove();
        if(cover) cover.classList.remove("has-photo");
        var fallback=cover&&cover.querySelector(".cover-fallback");
        if(fallback) fallback.classList.remove("is-hidden");
        return;
      }
      if(img.classList.contains("portrait")||img.classList.contains("logo")){
        img.remove();
        return;
      }
      if(img.classList.contains("gallery-photo")){
        var gallery=img.closest(".gallery");
        img.remove();
        if(gallery&&!gallery.querySelector("img")) gallery.remove();
        return;
      }
      if(img.classList.contains("comp-photo")){
        var card=img.closest("article");
        var media=img.closest(".comp-media");
        if(media) media.remove();
        if(card){
          card.classList.add("compact");
          var copy=card.querySelector(".card-copy");
          if(copy&&!copy.querySelector(".photo-missing")){
            var note=document.createElement("p");
            note.className="quiet photo-missing";
            note.textContent="Photo unavailable";
            var title=copy.querySelector("h3");
            if(title&&title.nextSibling) copy.insertBefore(note, title.nextSibling);
            else if(copy) copy.appendChild(note);
          }
        }
      }
    }
    Array.prototype.forEach.call(document.images,function(img){
      img.addEventListener("error",function(){drop(img);});
      if(img.complete&&img.naturalWidth===0) drop(img);
    });
  })();</script>`;
}

export function renderCmaPrintHtml(
  dto: CmaPresentationDto,
  options?: { fragment?: boolean },
): string {
  const illustrated = dto.subject.photoUrl ? " illustrated" : "";
  const body = `${cover(dto)}
    ${valuation(dto)}
    ${subjectSection(dto)}
    ${soldSection(dto)}
    ${competition(dto)}
    ${comparison(dto)}
    ${searchArea(dto)}
    ${closing(dto)}`;
  const css = documentCss(dto);
  const guard = imageGuardScript();
  if (options?.fragment) {
    return `<style>${css}</style>${guard}<article class="sheet"><main class="report${illustrated}">${body}</main></article>`;
  }
  return `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8" /><title>${esc(dto.subject.addressLine)} — Comparative Market Analysis</title><style>${css}</style></head><body>${guard}<article class="sheet"><main class="report${illustrated}">${body}</main></article></body></html>`;
}
