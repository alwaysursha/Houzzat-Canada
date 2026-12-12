/**
 * Startup and sign-out recovery.
 * A Keychain failure must not authenticate, keep a workspace open, or leave
 * the previous customer's cached records reachable.
 */

import assert from "node:assert/strict";
import { MobileAuthController } from "../src/state/auth-controller";
import {
  SECURE_STORAGE_KEYS,
  setSecureStorageEngine,
  type ISecureStorage,
} from "../src/storage/secure-storage";
import { setLeadCacheStore, leadCacheStore } from "../src/lib/lead-list-cache";
import {
  getChatsInboxCache,
  setChatsInboxCache,
} from "../src/lib/chats-inbox-cache";
import {
  clearConversationSessions,
  peekConversationSession,
  writeConversationSession,
} from "../src/lib/conversation-session";
import type { MobileChatPanel } from "../src/lib/chats-response";
import type { MobileUser } from "../src/types/auth";
import type { MobileWorkspaceMembership } from "../src/types/workspace";

class ScriptedStorage implements ISecureStorage {
  readonly store = new Map<string, string>();
  failGet = false;
  failClear = false;

  async getItem(key: string): Promise<string | null> {
    if (this.failGet) throw new Error("keychain get failed");
    return this.store.get(key) ?? null;
  }

  async setItem(key: string, value: string): Promise<void> {
    this.store.set(key, value);
  }

  async removeItem(key: string): Promise<void> {
    this.store.delete(key);
  }

  async clear(): Promise<void> {
    if (this.failClear) throw new Error("keychain clear failed");
    this.store.clear();
  }
}

const user: MobileUser = {
  id: "usr_recovery",
  email: "agent@teamali.com",
  name: "Recovery Agent",
};

const membership: MobileWorkspaceMembership = {
  id: "mem_recovery",
  workspaceId: "ws_previous",
  userId: "usr_recovery",
  role: "AGENT",
  status: "ACTIVE",
  workspace: {
    id: "ws_previous",
    slug: "previous-customer",
    displayName: "Previous Customer",
  },
};

const otherMembership: MobileWorkspaceMembership = {
  ...membership,
  id: "mem_other",
  workspaceId: "ws_other",
  workspace: {
    id: "ws_other",
    slug: "other-customer",
    displayName: "Other Customer",
  },
};

function panel(leadId: string): MobileChatPanel {
  return {
    conversation: {
      id: `conv_${leadId}`,
      leadId,
      status: "OPEN",
      createdAt: "2026-01-01T00:00:00.000Z",
      lastMessageAt: null,
      created: false,
    },
    assignedAgentId: null,
    viewer: { userId: user.id, isAssignedAgent: true, canMarkRead: true },
    unread: {
      count: 1,
      dividerMessageId: null,
      cutoffMode: "none",
      agentCursorValid: true,
    },
    messages: [],
    page: { limit: 30, hasMore: false, nextCursor: null },
  };
}

function seedPreviousCustomer(): void {
  setLeadCacheStore({
    workspaceId: "ws_previous",
    leads: [],
    totalCount: 1,
    timestamp: 1,
  });
  setChatsInboxCache({
    workspaceId: "ws_previous",
    rows: [],
    nextCursor: null,
    hasMore: false,
    filter: "all",
    q: "",
  });
  writeConversationSession("ws_previous", "lead_previous", panel("lead_previous"));
  writeConversationSession("ws_other", "lead_other", panel("lead_other"));
}

function assertSignedOut(auth: MobileAuthController): void {
  const snap = auth.getSnapshot();
  assert.equal(snap.state, "SIGNED_OUT");
  assert.equal(snap.user, null);
  assert.equal(snap.tokens, null);
  assert.equal(snap.activeWorkspace, null);
  assert.equal(snap.activeMembership, null);
  assert.equal(snap.memberships.length, 0);
  assert.notEqual(snap.state, "WORKSPACE_ACTIVE");
  assert.equal(leadCacheStore, null);
  assert.equal(
    getChatsInboxCache({ workspaceId: "ws_previous", filter: "all", q: "" }),
    null,
  );
  assert.equal(peekConversationSession("ws_previous", "lead_previous"), null);
}

async function run(): Promise<void> {
  const storage = new ScriptedStorage();
  setSecureStorageEngine(storage);
  clearConversationSessions();
  setLeadCacheStore(null);

  console.log("[1] Empty storage boots to sign-in");
  {
    const auth = new MobileAuthController();
    await auth.bootstrap();
    assert.equal(auth.getSnapshot().state, "SIGNED_OUT");
    assert.equal(auth.getSnapshot().activeWorkspace, null);
    assert.equal(auth.getSnapshot().tokens, null);
  }

  console.log("[2] Keychain read failure cannot authenticate or keep cached records");
  {
    storage.store.set(SECURE_STORAGE_KEYS.AUTH_TOKENS, JSON.stringify({
      accessToken: "stale-access",
      refreshToken: "stale-refresh",
      expiresAt: Date.now() + 60_000,
    }));
    storage.store.set(SECURE_STORAGE_KEYS.USER_PROFILE, JSON.stringify(user));
    storage.store.set(SECURE_STORAGE_KEYS.ACTIVE_WORKSPACE_ID, "ws_previous");
    storage.failGet = true;
    storage.failClear = true;
    seedPreviousCustomer();
    const auth = new MobileAuthController();
    await auth.bootstrap();
    assertSignedOut(auth);
    assert.equal(auth.getSnapshot().error, "Secure storage is unavailable on this device.");
    assert.equal(storage.store.get(SECURE_STORAGE_KEYS.AUTH_TOKENS) != null, true);
    storage.failGet = false;
    storage.failClear = false;
  }

  console.log("[3] Invalid stored tokens cannot open a workspace");
  {
    storage.store.set(SECURE_STORAGE_KEYS.AUTH_TOKENS, "not-json");
    storage.store.set(SECURE_STORAGE_KEYS.USER_PROFILE, JSON.stringify(user));
    storage.store.set(SECURE_STORAGE_KEYS.ACTIVE_WORKSPACE_ID, "ws_previous");
    seedPreviousCustomer();
    const auth = new MobileAuthController();
    await auth.bootstrap();
    assertSignedOut(auth);
    assert.equal(storage.store.get(SECURE_STORAGE_KEYS.AUTH_TOKENS) ?? null, null);
  }

  console.log("[4] Revoked refresh cannot open protected screens");
  {
    storage.store.set(
      SECURE_STORAGE_KEYS.AUTH_TOKENS,
      JSON.stringify({
        accessToken: "expired-access",
        refreshToken: "expired-refresh",
        expiresAt: Date.now() - 60_000,
      }),
    );
    storage.store.set(SECURE_STORAGE_KEYS.USER_PROFILE, JSON.stringify(user));
    storage.store.set(SECURE_STORAGE_KEYS.ACTIVE_WORKSPACE_ID, "ws_previous");
    seedPreviousCustomer();
    const originalFetch = globalThis.fetch;
    globalThis.fetch = (async () =>
      new Response(
        JSON.stringify({
          ok: false,
          code: "AUTH_REQUIRED",
          message: "Refresh token revoked",
        }),
        { status: 401, headers: { "content-type": "application/json" } },
      )) as typeof fetch;
    try {
      const auth = new MobileAuthController();
      await auth.bootstrap();
      assertSignedOut(auth);
      assert.equal(storage.store.get(SECURE_STORAGE_KEYS.AUTH_TOKENS) ?? null, null);
    } finally {
      globalThis.fetch = originalFetch;
    }
  }

  console.log("[5] Failed sign-out clear still closes the authenticated UI");
  {
    storage.failClear = false;
    storage.failGet = false;
    const auth = new MobileAuthController();
    const signedIn = await auth.mockAuthenticate({
      user,
      tokens: {
        accessToken: "live-access",
        refreshToken: "live-refresh",
        expiresAt: Date.now() + 60_000,
      },
      memberships: [membership],
    });
    assert.equal(signedIn.state, "WORKSPACE_ACTIVE");
    seedPreviousCustomer();
    storage.failClear = true;
    await auth.signOut();
    assertSignedOut(auth);
    assert.equal(auth.getSnapshot().error, "Secure storage is unavailable on this device.");
    assert.equal(storage.store.get(SECURE_STORAGE_KEYS.AUTH_TOKENS) != null, true);
    storage.failClear = false;
    storage.store.clear();
  }

  console.log("[6] Workspace change drops only that customer's cached records");
  {
    const auth = new MobileAuthController();
    const signedIn = await auth.mockAuthenticate({
      user,
      tokens: {
        accessToken: "mock_live",
        refreshToken: "mock_refresh",
        expiresAt: Date.now() + 60_000,
      },
      memberships: [membership, otherMembership],
    });
    assert.equal(signedIn.state, "WORKSPACE_SELECTION");
    const selected = await auth.selectWorkspace("ws_previous");
    assert.equal(selected, true);
    seedPreviousCustomer();
    await auth.changeWorkspace();
    assert.equal(auth.getSnapshot().state, "WORKSPACE_SELECTION");
    assert.equal(auth.getSnapshot().activeWorkspace, null);
    assert.equal(leadCacheStore, null);
    assert.equal(peekConversationSession("ws_previous", "lead_previous"), null);
    assert.ok(peekConversationSession("ws_other", "lead_other"));
    await auth.signOut();
    assert.equal(peekConversationSession("ws_other", "lead_other"), null);
    assert.equal(auth.getSnapshot().state, "SIGNED_OUT");
  }

  console.log("auth-recovery-ok");
}

run().catch((err: unknown) => {
  console.error(err);
  process.exit(1);
});
