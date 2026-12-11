import assert from "node:assert/strict";
import {
  formatVoiceDuration,
  peerTypingStillVisible,
  readChatReactions,
  readChatReply,
  readChatVoiceNote,
  readListingShare,
} from "../src/lib/chat-message-view";

assert.deepEqual(
  readChatReply({ senderName: "Sam", body: "Hello", deleted: false }),
  { senderName: "Sam", body: "Hello" },
);
assert.equal(readChatReply({ senderName: "Sam", deleted: true })?.body, "Deleted message");

assert.deepEqual(
  readChatReactions([
    { key: "👍", count: 2, reactedByMe: true },
    { key: "", count: 1, reactedByMe: false },
    { key: "❤️", count: 0, reactedByMe: false },
  ]),
  [{ key: "👍", count: 2, reactedByMe: true }],
);

assert.equal(formatVoiceDuration(12500), "0:12");
assert.deepEqual(
  readChatVoiceNote([
    { id: "a1", kind: "VOICE_NOTE", mimeType: "audio/mp4", durationMs: 12500 },
  ]),
  { id: "a1", mimeType: "audio/mp4", durationMs: 12500 },
);

const share = readListingShare({
  card: "LISTING_SHARE",
  version: 1,
  mlsNumber: "W123",
  listPrice: 799000,
  status: "ACTIVE",
  transactionType: "SALE",
  beds: 3,
  baths: 2,
  addressLine: "1 Main St",
  city: "Kitchener",
});
assert.equal(share && share !== "fallback" ? share.mlsNumber : "", "W123");
assert.equal(readListingShare({ card: "LISTING_SHARE", version: 2 }), "fallback");
assert.equal(readListingShare({ card: "OTHER" }), null);

assert.equal(peerTypingStillVisible(false, 0, 1000), false);
assert.equal(peerTypingStillVisible(true, 1000, 2000), true);
assert.equal(peerTypingStillVisible(true, 1000, 7000), false);

console.log("chat-message-view-ok");
