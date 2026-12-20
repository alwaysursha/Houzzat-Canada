import { CUSTOMER_CHAT_TEXT_MAX_LENGTH } from "@/lib/customer-chat/query";
import { normalizeCustomerChatDraft } from "@/lib/customer-chat/floating-chat";

export const QUICK_INQUIRY_VISITOR_KEY = "houzzat:quick-inquiry:visitor";

export type QuickInquiryDraftStorage = {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
};

export function quickInquiryDraftKey(input: {
  host: string;
  mlsNumber: string;
  sessionId: string;
}): string {
  const host = input.host.trim().toLowerCase() || "unknown-host";
  const mls = input.mlsNumber.trim().toUpperCase() || "unknown-listing";
  const session = input.sessionId.trim() || "anon";
  return `houzzat:quick-inquiry:draft:${host}:${mls}:${session}`;
}

export function quickInquiryGuestSessionId(
  storage: QuickInquiryDraftStorage,
): string {
  const existing = storage.getItem(QUICK_INQUIRY_VISITOR_KEY)?.trim();
  if (existing) return `guest:${existing}`;
  const created =
    typeof crypto !== "undefined" && "randomUUID" in crypto
      ? crypto.randomUUID()
      : `v${Date.now().toString(36)}`;
  storage.setItem(QUICK_INQUIRY_VISITOR_KEY, created);
  return `guest:${created}`;
}

export function readQuickInquiryDraft(
  storage: QuickInquiryDraftStorage,
  key: string,
): string {
  return normalizeCustomerChatDraft(storage.getItem(key));
}

export function writeQuickInquiryDraft(
  storage: QuickInquiryDraftStorage,
  key: string,
  draft: string,
): void {
  const next = normalizeCustomerChatDraft(draft);
  if (!next) {
    storage.removeItem(key);
    return;
  }
  storage.setItem(key, next.slice(0, CUSTOMER_CHAT_TEXT_MAX_LENGTH));
}

export function clearQuickInquiryDraft(
  storage: QuickInquiryDraftStorage,
  key: string,
): void {
  storage.removeItem(key);
}

/** After sign-in, keep the guest draft for this listing if the user has none. */
export function adoptGuestQuickInquiryDraft(input: {
  storage: QuickInquiryDraftStorage;
  host: string;
  mlsNumber: string;
  userId: string;
}): string {
  const userKey = quickInquiryDraftKey({
    host: input.host,
    mlsNumber: input.mlsNumber,
    sessionId: input.userId,
  });
  const userDraft = readQuickInquiryDraft(input.storage, userKey);
  if (userDraft) return userDraft;
  const guestKey = quickInquiryDraftKey({
    host: input.host,
    mlsNumber: input.mlsNumber,
    sessionId: quickInquiryGuestSessionId(input.storage),
  });
  const guestDraft = readQuickInquiryDraft(input.storage, guestKey);
  if (!guestDraft) return "";
  writeQuickInquiryDraft(input.storage, userKey, guestDraft);
  clearQuickInquiryDraft(input.storage, guestKey);
  return guestDraft;
}

export type QuickInquiryListingContext = {
  path: string;
  addressLine: string;
  city: string;
  mlsNumber: string;
};

function listingContextLines(
  listing: QuickInquiryListingContext,
): string[] {
  const path = listing.path.trim();
  const address = listing.addressLine.trim();
  const city = listing.city.trim();
  const mlsNumber = listing.mlsNumber.trim().toUpperCase();
  const lines: string[] = [];
  if (address && city) lines.push(`${address}, ${city}`);
  else if (address) lines.push(address);
  else if (city) lines.push(city);
  if (mlsNumber) lines.push(`Listing ${mlsNumber}`);
  if (path.startsWith("/listing/")) lines.push(path);
  return lines;
}

export function quickInquiryMessageBody(
  question: string,
  listingPathOrContext: string | QuickInquiryListingContext,
): string {
  const text = normalizeCustomerChatDraft(question).trim();
  const listing =
    typeof listingPathOrContext === "string"
      ? {
          path: listingPathOrContext,
          addressLine: "",
          city: "",
          mlsNumber: "",
        }
      : listingPathOrContext;
  const path = listing.path.trim();
  if (!text) return "";
  if (!path.startsWith("/listing/")) return text;
  if (text.includes(path)) return text;
  const context = listingContextLines(listing).join("\n");
  const reserved = context.length + 1;
  const budget = CUSTOMER_CHAT_TEXT_MAX_LENGTH - reserved;
  const clipped = budget > 0 ? text.slice(0, budget).trim() : text;
  if (!clipped) return text.slice(0, CUSTOMER_CHAT_TEXT_MAX_LENGTH);
  const combined = `${clipped}\n${context}`;
  if (combined.length <= CUSTOMER_CHAT_TEXT_MAX_LENGTH) return combined;
  return clipped;
}

export function shouldReplaceQuickInquiryDraft(input: {
  draft: string;
  nextQuestion: string;
  suggestions: readonly string[];
}): boolean {
  const current = input.draft.trim();
  if (!current) return true;
  if (current === input.nextQuestion.trim()) return true;
  return input.suggestions.includes(current);
}
