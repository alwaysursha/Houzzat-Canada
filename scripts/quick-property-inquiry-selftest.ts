/**
 * Quick Property Inquiry suggestions, draft scope, listing association, demo block.
 * Run: pnpm quick-property-inquiry:selftest
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import {
  adoptGuestQuickInquiryDraft,
  quickInquiryDraftKey,
  quickInquiryMessageBody,
  readQuickInquiryDraft,
  shouldReplaceQuickInquiryDraft,
  writeQuickInquiryDraft,
  type QuickInquiryDraftStorage,
} from "../src/lib/customer-chat/quick-inquiry-draft";
import { decideDemoListingChatInquiry } from "../src/lib/listings/demo/chat-inquiry";
import { decideQuickInquiryListingReference } from "../src/lib/listings/quick-inquiry-listing";
import { inquiryKindFromListing } from "../src/lib/listings/quick-inquiry-kind";
import { quickQuestions } from "../src/lib/listings/quick-questions";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");

function read(rel: string) {
  return readFileSync(join(root, rel), "utf8");
}

function memoryStorage(): QuickInquiryDraftStorage {
  const map = new Map<string, string>();
  return {
    getItem(key) {
      return map.get(key) ?? null;
    },
    setItem(key, value) {
      map.set(key, value);
    },
    removeItem(key) {
      map.delete(key);
    },
  };
}

function testSuggestedQuestions() {
  for (const kind of [
    "sale",
    "lease",
    "sold",
    "leased",
    "conditional",
    "off-market",
    "unknown",
  ] as const) {
    const questions = quickQuestions(kind);
    assert.equal(questions.length, 3);
    assert.equal(new Set(questions).size, 3);
    assert.ok(questions.every((item) => item.endsWith("?")));
  }
  assert.ok(quickQuestions("sale").includes("Is it still available?"));
  assert.ok(quickQuestions("lease").includes("Is parking included?"));
  assert.deepEqual(quickQuestions("unmapped"), quickQuestions("unknown"));
}

function testStatusMapping() {
  assert.equal(
    inquiryKindFromListing({ status: "ACTIVE", transactionType: "SALE" }),
    "sale",
  );
  assert.equal(
    inquiryKindFromListing({ status: "ACTIVE", transactionType: "LEASE" }),
    "lease",
  );
  assert.equal(
    inquiryKindFromListing({ status: "SOLD", transactionType: "SALE" }),
    "sold",
  );
  assert.equal(
    inquiryKindFromListing({ status: "SOLD", transactionType: "LEASE" }),
    "leased",
  );
  assert.equal(
    inquiryKindFromListing({ status: "LEASED", transactionType: "LEASE" }),
    "leased",
  );
  assert.equal(
    inquiryKindFromListing({
      status: "SOLD_CONDITIONAL",
      transactionType: "SALE",
    }),
    "conditional",
  );
  assert.equal(
    inquiryKindFromListing({ status: "EXPIRED", transactionType: "SALE" }),
    "off-market",
  );
  assert.equal(
    inquiryKindFromListing({
      status: "SOLD",
      transactionType: "SALE",
      detailsLocked: true,
    }),
    "unknown",
  );
  assert.equal(inquiryKindFromListing({ status: "NOPE" }), "unknown");
}

function testDraftScopeAndAuthAdopt() {
  const storage = memoryStorage();
  const guestKey = quickInquiryDraftKey({
    host: "bruce-bell.houzzatpro.com",
    mlsNumber: "DEMO-001",
    sessionId: "guest:abc",
  });
  const userKey = quickInquiryDraftKey({
    host: "bruce-bell.houzzatpro.com",
    mlsNumber: "DEMO-001",
    sessionId: "user-1",
  });
  const otherUserKey = quickInquiryDraftKey({
    host: "bruce-bell.houzzatpro.com",
    mlsNumber: "DEMO-001",
    sessionId: "user-2",
  });
  writeQuickInquiryDraft(storage, guestKey, "Is it still available?");
  assert.equal(readQuickInquiryDraft(storage, userKey), "");
  storage.setItem("houzzat:quick-inquiry:visitor", "abc");
  assert.equal(
    adoptGuestQuickInquiryDraft({
      storage,
      host: "bruce-bell.houzzatpro.com",
      mlsNumber: "DEMO-001",
      userId: "user-1",
    }),
    "Is it still available?",
  );
  assert.equal(readQuickInquiryDraft(storage, guestKey), "");
  assert.equal(readQuickInquiryDraft(storage, otherUserKey), "");
}

function testSuggestionReplaceAndListingBody() {
  const sale = quickQuestions("sale");
  assert.equal(
    shouldReplaceQuickInquiryDraft({
      draft: "",
      nextQuestion: sale[0]!,
      suggestions: sale,
    }),
    true,
  );
  assert.equal(
    shouldReplaceQuickInquiryDraft({
      draft: "Custom question about parking",
      nextQuestion: sale[0]!,
      suggestions: sale,
    }),
    false,
  );
  const body = quickInquiryMessageBody("Is it still available?", {
    path: "/listing/101-harbour-street-mississauga/DEMO-001",
    addressLine: "101 Harbour Street",
    city: "Mississauga",
    mlsNumber: "DEMO-001",
  });
  assert.ok(body.startsWith("Is it still available?"));
  assert.ok(body.includes("101 Harbour Street, Mississauga"));
  assert.ok(body.includes("Listing DEMO-001"));
  assert.ok(body.includes("/listing/101-harbour-street-mississauga/DEMO-001"));
}

async function testDemoInquiryGuard() {
  const demoBody =
    "Is it still available?\n/listing/101-mapleview-drive-mississauga/DEMO-001";
  const demo = await decideDemoListingChatInquiry({
    body: demoBody,
    workspaceId: "ws-demo",
    readMode: async () => "DEMO",
  });
  assert.equal(demo.refuse, true);
  const live = await decideDemoListingChatInquiry({
    body: "Is it still available?\n/listing/101-king-street-toronto/C1234567",
    workspaceId: "ws-live",
    readMode: async () => "LIVE_MLS",
  });
  assert.equal(live.refuse, false);
  const switchedOff = await decideDemoListingChatInquiry({
    body: demoBody,
    workspaceId: "ws-demo",
    readMode: async () => "LIVE_MLS",
  });
  assert.equal(switchedOff.refuse, true);
}

async function testListingReferenceResolve() {
  const skipped = await decideQuickInquiryListingReference({
    request: new Request("https://bruce-bell.houzzatpro.com/api/account/conversation/messages"),
    body: "Just a question",
    requireSession: async () => {
      throw new Error("session should not run without a listing URL");
    },
    loadListing: async () => {
      throw new Error("listing load should not run without a listing URL");
    },
  });
  assert.equal(skipped.ok, true);

  const allowed = await decideQuickInquiryListingReference({
    request: new Request("https://houzzat.com/api/account/conversation/messages"),
    body: "Is it still available?\n101 King Street, Toronto\nListing C1234567\n/listing/101-king-street-toronto/C1234567",
    requireSession: async () => true,
    loadListing: async (mlsNumber) => {
      assert.equal(mlsNumber, "C1234567");
      return { mlsNumber };
    },
  });
  assert.equal(allowed.ok, true);

  const soldAllowed = await decideQuickInquiryListingReference({
    request: new Request("https://houzzat.com/api/account/conversation/messages"),
    body: "What did this home sell for?\n/listing/101-king-street-toronto/C7654321",
    requireSession: async () => true,
    loadListing: async (mlsNumber) => ({ mlsNumber }),
  });
  assert.equal(soldAllowed.ok, true);

  const denied = await decideQuickInquiryListingReference({
    request: new Request("https://houzzat.com/api/account/conversation/messages"),
    body: "Is it still available?\n/listing/101-king-street-toronto/C1234567",
    requireSession: async () => true,
    loadListing: async () => null,
  });
  assert.equal(denied.ok, false);
  if (!denied.ok) {
    assert.equal(denied.status, 404);
  }
}

function testMountedCardAndSharedDetail() {
  const inquiry = read("src/components/listings/QuickPropertyInquiry.tsx");
  const panel = read("src/components/listings/ListingQaPanel.tsx");
  const detail = read("src/components/listings/ListingDetailView.tsx");
  const send = read("src/lib/conversations/customer-conversation.ts");
  assert.ok(inquiry.includes("Ask about this home"));
  assert.ok(inquiry.includes("Type your question…"));
  assert.ok(inquiry.includes("Send message"));
  assert.ok(panel.includes("CUSTOMER_CHAT_SEND_ROUTE"));
  assert.ok(panel.includes("addressLine"));
  assert.ok(panel.includes("mlsNumber"));
  assert.ok(panel.includes("callbackUrl: currentListingCallback"));
  assert.ok(panel.includes("clearQuickInquiryDraft"));
  assert.equal(panel.includes("resumeStartChatIntent"), false);
  assert.ok(detail.includes("<ListingQaPanel"));
  assert.ok(detail.includes("detailsLocked={detailsLocked}"));
  assert.ok(detail.includes("<ListingAgentCard"));
  assert.ok(detail.includes("<ListingMobileActionBar"));
  assert.ok(send.includes("decideDemoListingChatInquiry"));
  assert.ok(send.includes("decideQuickInquiryListingReference"));
  assert.ok(send.includes("Date.now() - latest.createdAt.getTime() < 15_000"));
  const sendFn = send.slice(
    send.indexOf("export async function handleCustomerConversationSend"),
    send.indexOf("export async function handleCustomerConversationRead"),
  );
  const demoIdx = sendFn.indexOf("decideDemoListingChatInquiry");
  const ensureIdx = sendFn.indexOf("ensureCustomerChatLead");
  assert.ok(demoIdx > 0 && ensureIdx > demoIdx);
}

async function main() {
  testSuggestedQuestions();
  testStatusMapping();
  testDraftScopeAndAuthAdopt();
  testSuggestionReplaceAndListingBody();
  await testDemoInquiryGuard();
  await testListingReferenceResolve();
  testMountedCardAndSharedDetail();
  console.log("PASS: quick property inquiry suggestions, drafts, demo guard.");
}

void main();
