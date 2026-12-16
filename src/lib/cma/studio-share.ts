/**
 * Client share actions for a saved CMA.
 * The message carries the branded link and the subject address.
 * It does not include sold prices, asking prices, or a valuation.
 */

export function cmaShareUrl(origin: string, token: string): string {
  const base = origin.replace(/\/$/, "");
  return `${base}/cma/${encodeURIComponent(token)}`;
}

export function cmaShareText(address: string, url: string): string {
  const place = address.trim() || "this property";
  return `Market analysis for ${place}.\n${url}\nPrepared for discussion. This is not an appraisal.`;
}

function phoneDigits(raw: string | null | undefined): string | null {
  if (!raw) return null;
  const digits = raw.replace(/\D/g, "");
  return digits.length >= 10 ? digits : null;
}

export function cmaWhatsAppHref(input: {
  url: string;
  address: string;
  phone?: string | null;
}): string {
  const text = encodeURIComponent(cmaShareText(input.address, input.url));
  const digits = phoneDigits(input.phone);
  const target = digits ? `https://wa.me/${digits}` : "https://wa.me/";
  return `${target}?text=${text}`;
}

export type CmaNativeShare = {
  title: string;
  text: string;
  url: string;
};

export function cmaNativeShare(input: {
  address: string;
  url: string;
}): CmaNativeShare {
  const address = input.address.trim() || "Market analysis";
  return {
    title: address,
    text: cmaShareText(address, input.url),
    url: input.url,
  };
}

export type DeliveryReadiness = {
  canShare: boolean;
  canEmail: boolean;
  shareBlock: string | null;
  emailBlock: string | null;
};

export function deliveryReadiness(input: {
  token: string | null;
  leadId: string | null;
  revoked: boolean;
}): DeliveryReadiness {
  if (input.revoked) {
    return {
      canShare: false,
      canEmail: false,
      shareBlock: "This report link is revoked.",
      emailBlock: "Restore the report link before emailing.",
    };
  }
  if (!input.token) {
    return {
      canShare: false,
      canEmail: false,
      shareBlock: "Save a draft to create the share link.",
      emailBlock: "Save a draft before emailing.",
    };
  }
  if (!input.leadId) {
    return {
      canShare: false,
      canEmail: false,
      shareBlock: "Download the PDF for a standalone report. Attach a lead before sending a client invitation.",
      emailBlock: "Attach a lead before sending a client invitation.",
    };
  }
  return {
    canShare: true,
    canEmail: true,
    shareBlock: null,
    emailBlock: null,
  };
}
