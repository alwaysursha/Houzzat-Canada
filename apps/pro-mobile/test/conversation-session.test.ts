/**
 * Shared conversation cache, dedupe, and contact-update stamps.
 * Run from apps/pro-mobile:
 *   pnpm exec tsx --tsconfig tsconfig.runtime.json test/conversation-session.test.ts
 */

import assert from "node:assert/strict";
import { readContactUpdateRequestState } from "../src/lib/crm-native";
import {
  beginConversationRequest,
  clearConversationSessions,
  mergeLatestConversation,
  peekConversationSession,
  writeConversationSession,
} from "../src/lib/conversation-session";
import type { MobileChatPanel } from "../src/lib/chats-response";

function panel(ids: string[], cursor: string | null): MobileChatPanel {
  return {
    conversation: {
      id: "conv",
      leadId: "lead",
      status: "OPEN",
      createdAt: "2026-01-01T00:00:00.000Z",
      lastMessageAt: null,
      created: false,
      customerLastReadAt: null,
    },
    assignedAgentId: "agent",
    viewer: { userId: "agent", isAssignedAgent: true, canMarkRead: true },
    unread: { count: 0, dividerMessageId: null, cutoffMode: "none", agentCursorValid: true },
    messages: ids.map((id, index) => ({
      id,
      conversationId: "conv",
      senderKind: "CUSTOMER",
      senderName: "Lead",
      body: id,
      kind: "TEXT",
      createdAt: new Date(Date.UTC(2026, 0, 1, 0, index)).toISOString(),
      deliveredAt: null,
      smsSource: null,
      providerStatus: null,
      payload: null,
    })),
    page: { limit: 30, hasMore: cursor != null, nextCursor: cursor },
  };
}

clearConversationSessions();
writeConversationSession("ws-a", "lead-1", panel(["m1"], null));
assert.equal(peekConversationSession("ws-a", "lead-1")?.messages.length, 1);
assert.equal(peekConversationSession("ws-b", "lead-1"), null);
clearConversationSessions("ws-a");
assert.equal(peekConversationSession("ws-a", "lead-1"), null);

const older = panel(["m1", "m2"], "cursor-old");
const latest = panel(["m2", "m3"], null);
const merged = mergeLatestConversation(older, latest);
assert.deepEqual(
  merged.messages.map((message) => message.id),
  ["m1", "m2", "m3"],
);
assert.equal(merged.page.nextCursor, "cursor-old");

async function main() {
  let calls = 0;
  const first = beginConversationRequest("same", async () => {
    calls += 1;
    await new Promise((resolve) => setTimeout(resolve, 10));
    return "ok";
  });
  const second = beginConversationRequest("same", async () => {
    calls += 1;
    return "other";
  });
  assert.equal(await first, "ok");
  assert.equal(await second, "ok");
  assert.equal(calls, 1);

  assert.deepEqual(
    readContactUpdateRequestState({
      phoneVerification: "Agent Verified",
      phoneUpdateRequestedAt: null,
      emailUpdateRequestedAt: "2026-01-01T00:00:00.000Z",
    }),
    {
      phoneUpdateRequestedAt: null,
      emailUpdateRequestedAt: "2026-01-01T00:00:00.000Z",
    },
  );
  assert.equal(readContactUpdateRequestState({ phoneVerification: "Agent Verified" }), null);
  console.log("conversation-session-ok");
}

void main();
