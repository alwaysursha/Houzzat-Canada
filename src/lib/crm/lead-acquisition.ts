/**
 * First-party acquisition labels for CRM.
 * Paid is never inferred from a referrer domain alone.
 * Organic social and paid social require an explicit medium or click id.
 */

export type AcquisitionSource =
  | "Google Search"
  | "Google Ads"
  | "Bing Search"
  | "Microsoft Ads"
  | "Yahoo Search"
  | "Facebook"
  | "Instagram"
  | "TikTok"
  | "Email Marketing"
  | "External Referral"
  | "Direct"
  | "Unknown"
  | "Other";

export type AcquisitionChannel =
  | "Organic Search"
  | "Paid Search"
  | "Paid Social"
  | "Organic Social"
  | "Display"
  | "Email"
  | "Referral"
  | "Direct"
  | "Unknown";

export type AcquisitionSignals = {
  utmSource?: string | null;
  utmMedium?: string | null;
  utmCampaign?: string | null;
  referrer?: string | null;
  gclid?: string | null;
  gbraid?: string | null;
  wbraid?: string | null;
  msclkid?: string | null;
};

export type ClassifiedAcquisition = {
  source: AcquisitionSource;
  channel: AcquisitionChannel;
  campaign: string | null;
};

function clean(value: string | null | undefined): string {
  return (value ?? "").trim().toLowerCase();
}

function hostOf(referrer: string | null | undefined): string {
  const raw = (referrer ?? "").trim();
  if (!raw) return "";
  try {
    const withProtocol = raw.includes("://") ? raw : `https://${raw}`;
    return new URL(withProtocol).hostname.replace(/^www\./, "").toLowerCase();
  } catch {
    return "";
  }
}

function hasGoogleClick(input: AcquisitionSignals): boolean {
  return Boolean(input.gclid?.trim() || input.gbraid?.trim() || input.wbraid?.trim());
}

function paidChannel(medium: string, social: boolean): AcquisitionChannel {
  if (medium.includes("display") || medium === "cpm" || medium === "banner") {
    return "Display";
  }
  if (
    social &&
    (medium.includes("social") || medium === "cpc" || medium === "ppc" || medium === "paid")
  ) {
    return "Paid Social";
  }
  return "Paid Search";
}

function socialSource(source: string, host: string): AcquisitionSource | null {
  const blob = `${source} ${host}`;
  if (blob.includes("instagram")) return "Instagram";
  if (blob.includes("tiktok")) return "TikTok";
  if (blob.includes("facebook") || blob.includes("fb.com")) return "Facebook";
  return null;
}

function isPaidMedium(medium: string): boolean {
  return (
    medium === "cpc" ||
    medium === "ppc" ||
    medium === "paid" ||
    medium === "paidsearch" ||
    medium === "paid-search" ||
    medium === "paidsocial" ||
    medium === "paid-social" ||
    medium === "cpm" ||
    medium === "display" ||
    medium === "banner"
  );
}

export function classifyAcquisition(
  input: AcquisitionSignals,
): ClassifiedAcquisition {
  const source = clean(input.utmSource);
  const medium = clean(input.utmMedium);
  const campaign = input.utmCampaign?.trim() || null;
  const host = hostOf(input.referrer);
  const googleClick = hasGoogleClick(input);
  const microsoftClick = Boolean(input.msclkid?.trim());
  const social = socialSource(source, host);

  if (googleClick) {
    return {
      source: "Google Ads",
      channel: paidChannel(medium, Boolean(social)),
      campaign,
    };
  }
  if (microsoftClick) {
    return {
      source: "Microsoft Ads",
      channel: paidChannel(medium, false),
      campaign,
    };
  }

  if (medium === "email" || source === "email" || source === "newsletter") {
    return { source: "Email Marketing", channel: "Email", campaign };
  }

  if (isPaidMedium(medium)) {
    if (source.includes("google")) {
      return {
        source: "Google Ads",
        channel: paidChannel(medium, false),
        campaign,
      };
    }
    if (source.includes("bing") || source.includes("microsoft")) {
      return {
        source: "Microsoft Ads",
        channel: paidChannel(medium, false),
        campaign,
      };
    }
    if (social) {
      return { source: social, channel: "Paid Social", campaign };
    }
    if (source) return { source: "Other", channel: paidChannel(medium, false), campaign };
  }

  if (medium === "organic" || medium === "organic-social" || medium === "organic_social") {
    if (source.includes("google") || host.includes("google.")) {
      return { source: "Google Search", channel: "Organic Search", campaign };
    }
    if (source.includes("bing") || host.includes("bing.")) {
      return { source: "Bing Search", channel: "Organic Search", campaign };
    }
    if (source.includes("yahoo") || host.includes("yahoo.")) {
      return { source: "Yahoo Search", channel: "Organic Search", campaign };
    }
    if (social) return { source: social, channel: "Organic Social", campaign };
    if (source) return { source: "Other", channel: "Organic Search", campaign };
  }

  if (social && !medium) {
    return { source: social, channel: "Unknown", campaign };
  }

  if (host.includes("google.")) {
    return { source: "Google Search", channel: "Organic Search", campaign };
  }
  if (host.includes("bing.")) {
    return { source: "Bing Search", channel: "Organic Search", campaign };
  }
  if (host.endsWith("yahoo.com") || host.includes("search.yahoo.")) {
    return { source: "Yahoo Search", channel: "Organic Search", campaign };
  }
  if (social) return { source: social, channel: "Unknown", campaign };

  if (host && !host.endsWith("houzzat.com") && !host.endsWith("houzzatpro.com")) {
    return { source: "External Referral", channel: "Referral", campaign };
  }

  if (source && !medium) {
    if (source.includes("google")) {
      return { source: "Google Search", channel: "Unknown", campaign };
    }
    return { source: "Other", channel: "Unknown", campaign };
  }

  const anySignal = Boolean(source || medium || campaign || host || googleClick || microsoftClick);
  if (!anySignal) return { source: "Direct", channel: "Direct", campaign: null };
  return { source: "Unknown", channel: "Unknown", campaign };
}

/** A later direct visit must not replace an earlier acquisition. */
export function preserveFirstTouch(
  first: AcquisitionSignals | null,
  later: AcquisitionSignals | null,
): AcquisitionSignals | null {
  if (!first) return later;
  const classified = classifyAcquisition(first);
  if (classified.source === "Direct" && later) {
    const next = classifyAcquisition(later);
    if (next.source !== "Direct") return later;
  }
  return first;
}

export type LeadAcquisitionView = {
  originalSource: AcquisitionSource;
  channel: AcquisitionChannel;
  campaign: string | null;
  firstVisit: string | null;
  registeredAt: string | null;
  registrationPage: string | null;
  registrationProperty: string | null;
  latestSource: AcquisitionSource | null;
  recorded: boolean;
};

function asRecord(value: unknown): Record<string, unknown> | null {
  if (value && typeof value === "object" && !Array.isArray(value)) {
    return value as Record<string, unknown>;
  }
  return null;
}

function str(value: unknown): string | null {
  return typeof value === "string" && value.trim() ? value.trim() : null;
}

export function signalsFromCapture(capture: unknown): AcquisitionSignals {
  const ctx = asRecord(capture);
  if (!ctx) return {};
  return {
    utmSource: str(ctx.utmSource),
    utmMedium: str(ctx.utmMedium),
    utmCampaign: str(ctx.utmCampaign),
    referrer: str(ctx.referrer),
    gclid: str(ctx.gclid),
    gbraid: str(ctx.gbraid),
    wbraid: str(ctx.wbraid),
    msclkid: str(ctx.msclkid),
  };
}

export function presentLeadAcquisition(input: {
  recorded: boolean;
  first: AcquisitionSignals | null;
  latest: AcquisitionSignals | null;
  campaignFallback?: string | null;
  firstVisit: string | null;
  registeredAt: string | null;
  registrationPage: string | null;
  registrationProperty: string | null;
}): LeadAcquisitionView {
  if (!input.recorded) {
    return {
      originalSource: "Unknown",
      channel: "Unknown",
      campaign: null,
      firstVisit: null,
      registeredAt: input.registeredAt,
      registrationPage: input.registrationPage,
      registrationProperty: input.registrationProperty,
      latestSource: null,
      recorded: false,
    };
  }
  const first = preserveFirstTouch(input.first, null) ?? {};
  const original = classifyAcquisition(first);
  const campaign = original.campaign ?? input.campaignFallback?.trim() ?? null;
  const latestSignals = input.latest;
  const latest = latestSignals ? classifyAcquisition(latestSignals).source : null;
  return {
    originalSource: original.source,
    channel: original.channel,
    campaign,
    firstVisit: input.firstVisit,
    registeredAt: input.registeredAt,
    registrationPage: input.registrationPage,
    registrationProperty: input.registrationProperty,
    latestSource: latest && latest !== original.source ? latest : latest,
    recorded: true,
  };
}

export function formatQualificationSummary(input: {
  ownsHome: boolean | null;
  mortgageFinancing: string | null;
  purchaseTimeframe: string | null;
  cities: string[];
  propertyTypes: string[];
  minPrice: number | null;
  maxPrice: number | null;
  minBeds: number | null;
}): string | null {
  const lines: string[] = [];
  if (input.ownsHome === true) lines.push("Owns a home");
  if (input.ownsHome === false) lines.push("Does not own a home");
  if (input.mortgageFinancing?.trim()) {
    lines.push(`Financing: ${input.mortgageFinancing.trim()}`);
  }
  if (input.purchaseTimeframe?.trim()) {
    lines.push(`Timeframe: ${input.purchaseTimeframe.trim()}`);
  }
  if (input.cities.length) lines.push(`Cities: ${input.cities.join(", ")}`);
  if (input.propertyTypes.length) {
    lines.push(`Property types: ${input.propertyTypes.join(", ")}`);
  }
  if (input.minPrice != null || input.maxPrice != null) {
    lines.push(
      `Price: ${input.minPrice ?? "any"}–${input.maxPrice ?? "any"}`,
    );
  }
  if (input.minBeds != null) lines.push(`Beds: ${input.minBeds}+`);
  if (!lines.length) return null;
  return lines.join("\n");
}
