import assert from "node:assert/strict";
import {
  clearReadCache,
  invalidateReadCache,
  peekReadCache,
  readCacheSize,
  readCacheTtlMs,
  shouldKeepReadResult,
  storeReadCache,
} from "../src/lib/read-cache";

clearReadCache();

assert.equal(readCacheTtlMs("/auth/login"), null);
assert.equal(readCacheTtlMs("/auth/forgot-password"), null);
assert.equal(readCacheTtlMs("/launchpad"), null);
assert.equal(readCacheTtlMs("/leads?limit=50"), null);
assert.equal(readCacheTtlMs("/leads/abc/conversation"), null);
assert.equal(readCacheTtlMs("/conversations"), null);
assert.equal(readCacheTtlMs("/appointments"), null);
assert.equal(readCacheTtlMs("/activity"), null);
assert.equal(readCacheTtlMs("/tasks"), 30_000);
assert.equal(readCacheTtlMs("/properties/search"), 30_000);

storeReadCache("userA:AGENT:ws-a", "/tasks", { ok: false, code: "AUTH_REQUIRED", message: "no" });
assert.equal(peekReadCache("userA:AGENT:ws-a", "/tasks"), null);

storeReadCache("userA:AGENT:ws-a", "/conversations", { ok: true, data: { rows: [1] } });
assert.equal(peekReadCache("userA:AGENT:ws-a", "/conversations"), null);

storeReadCache("userA:AGENT:ws-a", "/tasks", { ok: true, data: { rows: ["a"] } }, 1_000);
storeReadCache("userB:AGENT:ws-a", "/tasks", { ok: true, data: { rows: ["b"] } }, 1_000);
storeReadCache("userA:ADMIN:ws-a", "/tasks", { ok: true, data: { rows: ["admin"] } }, 1_000);
const agent = peekReadCache("userA:AGENT:ws-a", "/tasks", 1_000 + 29_000);
const otherAccount = peekReadCache("userB:AGENT:ws-a", "/tasks", 1_000);
const admin = peekReadCache("userA:ADMIN:ws-a", "/tasks", 1_000);
assert.equal(agent && agent.ok && (agent.data as { rows: string[] }).rows[0], "a");
assert.equal(otherAccount && otherAccount.ok && (otherAccount.data as { rows: string[] }).rows[0], "b");
assert.equal(admin && admin.ok && (admin.data as { rows: string[] }).rows[0], "admin");
assert.equal(peekReadCache("userA:AGENT:ws-a", "/tasks", 1_000 + 30_001), null);

invalidateReadCache("ws-a", "/tasks/abc");
assert.equal(peekReadCache("userA:AGENT:ws-a", "/tasks", 1_000), null);
assert.equal(peekReadCache("userB:AGENT:ws-a", "/tasks", 1_000), null);
assert.equal(peekReadCache("userA:ADMIN:ws-a", "/tasks", 1_000), null);

assert.equal(
  shouldKeepReadResult(
    { accountId: "userA", role: "AGENT", workspaceId: "ws-a" },
    { accountId: "userA", role: "AGENT", workspaceId: "ws-a" },
  ),
  true,
);
assert.equal(
  shouldKeepReadResult(
    { accountId: "userA", role: "AGENT", workspaceId: "ws-a" },
    { accountId: "userB", role: "AGENT", workspaceId: "ws-a" },
  ),
  false,
);
assert.equal(
  shouldKeepReadResult(
    { accountId: "userA", role: "AGENT", workspaceId: "ws-a" },
    { accountId: "userA", role: "ADMIN", workspaceId: "ws-a" },
  ),
  false,
);
assert.equal(
  shouldKeepReadResult(
    { accountId: "userA", role: "AGENT", workspaceId: "ws-a" },
    { accountId: "userA", role: "AGENT", workspaceId: "ws-b" },
  ),
  false,
);
assert.equal(
  shouldKeepReadResult(
    { accountId: "", role: "", workspaceId: "" },
    { accountId: "", role: "", workspaceId: "" },
  ),
  false,
);

clearReadCache();
assert.equal(readCacheSize(), 0);

for (let i = 0; i < 60; i += 1) {
  storeReadCache("ws-a", `/tasks?page=${i}`, { ok: true, data: i }, i);
}
assert.equal(readCacheSize() <= 48, true);
assert.equal(peekReadCache("ws-a", "/tasks?page=0", 0), null);
assert.ok(peekReadCache("ws-a", "/tasks?page=59", 59));

console.log("read-cache-ok");
