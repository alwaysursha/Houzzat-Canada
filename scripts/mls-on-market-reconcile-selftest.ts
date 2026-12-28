/**
 * Off-market reconciliation. In-memory feeds only — no PropTx, no MLS sync.
 * Run: pnpm mls:on-market-reconcile:selftest
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import type { ListingStatus } from "@prisma/client";
import {
  assertListingMirrorsCompatible,
  PROPTX_LISTING_PROVIDER_KEY,
  PROPTX_TRREB_ORGANIZATION_SLUG,
  PropTxProvenanceError,
} from "@/lib/proptx/listing-provenance";
import {
  buildDiscoveryPath,
  classifyVowProperty,
  commitReconciledListingStatus,
  emptyOnMarketReconcileStats,
  listingEligibleForReconcile,
  ON_MARKET_DISCOVER_CURSOR,
  ON_MARKET_ROTATE_CURSOR,
  ON_MARKET_TYPESENSE_RETRY_CURSOR,
  reconcileStatusHistoryEvents,
  rotationDailyBudget,
  runOnMarketReconciliation,
  type PropertyFetchResult,
  type ReconcileDeps,
  type ReconcileListing,
  type ReconcileWriteClient,
  type ReconcileWriteDb,
  type StatusUpdate,
} from "@/lib/proptx/mls-on-market-reconcile";
import type { PropTxProperty } from "@/lib/proptx/map-listing";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
function read(rel: string) {
  return readFileSync(join(root, rel), "utf8");
}

const provenance = {
  organizationId: "org-trreb",
  organizationSlug: PROPTX_TRREB_ORGANIZATION_SLUG,
  providerKey: PROPTX_LISTING_PROVIDER_KEY,
};

function listing(
  listingKey: string,
  patch: Partial<ReconcileListing> = {},
): ReconcileListing {
  return {
    id: listingKey,
    listingKey,
    mlsNumber: listingKey,
    status: "ACTIVE",
    transactionType: "SALE",
    city: "Toronto",
    soldAt: null,
    soldPrice: null,
    dataSource: "mls",
    isMock: false,
    organizationId: provenance.organizationId,
    providerKey: provenance.providerKey,
    ...patch,
  };
}

function property(
  listingKey: string,
  patch: PropTxProperty,
): PropTxProperty {
  return { ListingKey: listingKey, ...patch };
}

type Harness = {
  cursors: Map<string, string>;
  applied: StatusUpdate[];
  pushed: string[];
  fetched: string[];
  discoverCalls: string[];
  deps: ReconcileDeps;
};

function harness(options: {
  rows?: ReconcileListing[];
  soldAt?: ReconcileListing[];
  byKey?: ReconcileListing[];
  fetch?: (listingKey: string) => PropertyFetchResult;
  discover?: ReconcileDeps["discoverPage"];
  count?: number;
  pushOk?: boolean | ((id: string) => boolean);
  allowlist?: string[];
  applyStatus?: ReconcileDeps["applyStatus"];
}): Harness {
  const cursors = new Map<string, string>();
  const applied: StatusUpdate[] = [];
  const pushed: string[] = [];
  const fetched: string[] = [];
  const discoverCalls: string[] = [];
  const rows = options.rows ?? [];
  const resources = new Set<string>();
  const deps: ReconcileDeps = {
    now: () => new Date("2026-09-21T22:00:00Z"),
    async getCursor(resource) {
      resources.add(resource);
      if (resource === "Property" || resource === "Media") {
        throw new Error(`reconcile touched ${resource} cursor`);
      }
      return cursors.get(resource) ?? null;
    },
    async setCursor(resource, cursor) {
      resources.add(resource);
      if (resource === "Property" || resource === "Media") {
        throw new Error(`reconcile touched ${resource} cursor`);
      }
      cursors.set(resource, cursor);
    },
    async loadOnMarketByKeys(keys) {
      const wanted = new Set(keys);
      return (options.byKey ?? rows).filter((row) => wanted.has(row.listingKey));
    },
    async loadActiveWithSoldAt() {
      return options.soldAt ?? [];
    },
    async loadRotationPage(afterKey, limit) {
      return rows
        .filter((row) => row.listingKey > afterKey)
        .sort((a, b) => a.listingKey.localeCompare(b.listingKey))
        .slice(0, limit);
    },
    async countAllowlistedOnMarket() {
      return options.count ?? rows.length;
    },
    async discoverPage(path) {
      discoverCalls.push(path);
      if (!options.discover) return { ok: true, listingKeys: [], nextPath: null };
      return options.discover(path);
    },
    async fetchProperty(listingKey) {
      fetched.push(listingKey);
      return (
        options.fetch?.(listingKey) ?? {
          ok: true,
          row: property(listingKey, { StandardStatus: "Active" }),
        }
      );
    },
    async applyStatus(row, update, propertyRow) {
      if (options.applyStatus) return options.applyStatus(row, update, propertyRow);
      void propertyRow;
      try {
        assertListingMirrorsCompatible(
          provenance,
          {
            organizationId: row.organizationId,
            providerKey: row.providerKey,
          },
          { listingId: row.id, mlsNumber: row.mlsNumber },
        );
      } catch (err) {
        if (err instanceof PropTxProvenanceError) return "provenance_blocked";
        throw err;
      }
      applied.push(update);
      row.status = update.status;
      row.transactionType = update.transactionType;
      return "applied";
    },
    async pushTypesense(listingId) {
      pushed.push(listingId);
      if (typeof options.pushOk === "function") return options.pushOk(listingId);
      return options.pushOk !== false;
    },
  };
  return { cursors, applied, pushed, fetched, discoverCalls, deps };
}

async function rotateOne(
  row: ReconcileListing,
  fetch: PropertyFetchResult,
  extra: Partial<Parameters<typeof harness>[0]> = {},
) {
  const h = harness({
    rows: [row],
    count: 1,
    fetch: () => fetch,
    ...extra,
  });
  h.cursors.set(ON_MARKET_DISCOVER_CURSOR, "2026-09-21T00:00:00Z");
  const stats = await runOnMarketReconciliation(h.deps, {
    mode: "full",
    maxDiscoverPages: 5,
    rotationDays: 7,
    rotationBudgetOverride: 1,
    allowlist: extra.allowlist ?? ["Toronto"],
  });
  return { ...h, stats };
}

async function main() {
  console.log("\n=== MLS ON-MARKET RECONCILE SELFTEST ===\n");

  assert.equal(rotationDailyBudget(78814, 7), Math.ceil(78814 / 7));
  assert.equal(rotationDailyBudget(78814, 1), 78814);
  assert.equal(rotationDailyBudget(78814, 3), Math.ceil(78814 / 3));
  assert.equal(rotationDailyBudget(78814, 14), Math.ceil(78814 / 14));
  assert.equal(rotationDailyBudget(10, 5), 2);
  assert.equal(rotationDailyBudget(1, 7), 1);
  assert.equal(rotationDailyBudget(0, 7), 0);
  assert.equal(Math.ceil(78814 / 7), 11260);
  console.log("[1] 7-day budget follows inventory size... PASS");

  {
    const recognized = (
      key: string,
      patch: PropTxProperty,
    ): ListingStatus | null => {
      const result = classifyVowProperty(key, property(key, patch));
      return result.kind === "recognized" ? result.status : null;
    };
    assert.equal(
      recognized("K", { StandardStatus: "Closed", TransactionType: "For Sale" }),
      "SOLD",
    );
    assert.equal(
      recognized("K", { StandardStatus: "Closed", TransactionType: "For Lease" }),
      "LEASED",
    );
    assert.equal(recognized("K", { MlsStatus: "Leased" }), "LEASED");
    assert.equal(recognized("K", { StandardStatus: "Expired" }), "EXPIRED");
    assert.equal(recognized("K", { MlsStatus: "Terminated" }), "TERMINATED");
    assert.equal(recognized("K", { StandardStatus: "Suspended" }), "SUSPENDED");
    assert.equal(recognized("K", { StandardStatus: "Active" }), "ACTIVE");
    assert.equal(
      recognized("K", { StandardStatus: "Active Under Contract" }),
      "SOLD_CONDITIONAL",
    );
    assert.equal(
      classifyVowProperty("K", property("K", { StandardStatus: "Coming Soon" }))
        .kind,
      "unknown_status",
    );
    assert.equal(
      classifyVowProperty("K", property("K", { ContractStatus: "Active" })).kind,
      "missing_status",
    );
    assert.equal(
      classifyVowProperty("K", property("OTHER", { StandardStatus: "Closed" }))
        .kind,
      "key_mismatch",
    );
    assert.equal(classifyAuthoritativeIgnoresDefault(), null);
    console.log("[2] Explicit statuses only; unknown/missing/mismatch rejected... PASS");
  }

  {
    const sold = await rotateOne(listing("A"), {
      ok: true,
      row: property("A", { StandardStatus: "Closed", ClosePrice: 900000 }),
    });
    assert.equal(sold.applied.length, 1);
    assert.equal(sold.applied[0]?.status, "SOLD");
    assert.equal(sold.pushed.length, 1);
    assert.equal(sold.stats.sold, 1);
    assert.equal(sold.cursors.get(ON_MARKET_ROTATE_CURSOR), "A");

    const leased = await rotateOne(
      listing("A", { transactionType: "LEASE" }),
      { ok: true, row: property("A", { MlsStatus: "Leased", TransactionType: "For Lease" }) },
    );
    assert.equal(leased.applied[0]?.status, "LEASED");
    assert.equal(leased.stats.leased, 1);

    const expired = await rotateOne(listing("A"), {
      ok: true,
      row: property("A", { StandardStatus: "Expired" }),
    });
    assert.equal(expired.applied[0]?.status, "EXPIRED");
    assert.equal(expired.stats.expired, 1);

    const terminated = await rotateOne(listing("A"), {
      ok: true,
      row: property("A", { MlsStatus: "Terminated" }),
    });
    assert.equal(terminated.applied[0]?.status, "TERMINATED");

    const suspended = await rotateOne(listing("A"), {
      ok: true,
      row: property("A", { StandardStatus: "Suspended" }),
    });
    assert.equal(suspended.applied[0]?.status, "SUSPENDED");
    console.log("[3] SOLD / LEASED / EXPIRED / TERMINATED / SUSPENDED write... PASS");
  }

  {
    const active = await rotateOne(listing("A"), {
      ok: true,
      row: property("A", { StandardStatus: "Active" }),
    });
    assert.equal(active.applied.length, 0);
    assert.equal(active.pushed.length, 0);
    assert.equal(active.stats.unchanged, 1);
    assert.equal(active.cursors.get(ON_MARKET_ROTATE_CURSOR), "A");

    const conditional = await rotateOne(
      listing("A", { status: "SOLD_CONDITIONAL" }),
      {
        ok: true,
        row: property("A", { StandardStatus: "Active Under Contract" }),
      },
    );
    assert.equal(conditional.applied.length, 0);
    assert.equal(conditional.stats.unchanged, 1);
    assert.notEqual(conditional.stats.sold, 1);
    console.log("[4] ACTIVE and SOLD_CONDITIONAL stay on-market without a write... PASS");
  }

  {
    const unknown = await rotateOne(listing("A"), {
      ok: true,
      row: property("A", { StandardStatus: "Coming Soon" }),
    });
    assert.equal(unknown.applied.length, 0);
    assert.equal(unknown.stats.unresolved, 1);
    assert.equal(unknown.cursors.get(ON_MARKET_ROTATE_CURSOR), "A");

    const missing = await rotateOne(listing("A"), {
      ok: true,
      row: property("A", {}),
    });
    assert.equal(missing.applied.length, 0);
    assert.equal(missing.stats.unresolved, 1);

    const mismatch = await rotateOne(listing("A"), {
      ok: true,
      row: property("OTHER", { StandardStatus: "Closed" }),
    });
    assert.equal(mismatch.applied.length, 0);
    assert.equal(mismatch.stats.unresolved, 1);
    assert.equal(mismatch.cursors.get(ON_MARKET_ROTATE_CURSOR), "A");

    for (const kind of ["not_found", "empty"] as const) {
      const unresolved = await rotateOne(listing("A"), { ok: false, kind });
      assert.equal(unresolved.applied.length, 0);
      assert.equal(unresolved.stats.unresolved, 1);
      assert.equal(unresolved.cursors.get(ON_MARKET_ROTATE_CURSOR), "A");
    }
    console.log("[5] Unknown, missing, mismatch, 404, and empty do not change status... PASS");
  }

  {
    for (const kind of ["timeout", "rate_limited", "server"] as const) {
      const stopped = await rotateOne(listing("A"), { ok: false, kind });
      assert.equal(stopped.applied.length, 0);
      assert.equal(stopped.cursors.get(ON_MARKET_ROTATE_CURSOR), undefined);
      assert.equal(stopped.stats.rotationChecked, 0);
      if (kind === "rate_limited") assert.equal(stopped.stats.rateLimited, 1);
      else assert.equal(stopped.stats.transient, 1);
    }
    console.log("[6] Timeout, 429, and 5xx do not complete the key... PASS");
  }

  {
    const h = harness({
      count: 0,
      byKey: [listing("DISC")],
      discover(path) {
        assert.ok(path.includes("$select=ListingKey"));
        return { ok: true, listingKeys: ["DISC"], nextPath: null };
      },
      fetch: () => ({
        ok: true,
        row: property("DISC", { StandardStatus: "Closed" }),
      }),
    });
    h.cursors.set(ON_MARKET_DISCOVER_CURSOR, "2026-09-20T00:00:00Z");
    const stats = await runOnMarketReconciliation(h.deps, {
      mode: "full",
      maxDiscoverPages: 5,
      rotationDays: 7,
      rotationBudgetOverride: null,
      allowlist: ["Toronto"],
    });
    assert.equal(h.fetched.length, 1);
    assert.equal(h.fetched[0], "DISC");
    assert.equal(h.applied[0]?.status, "SOLD");
    assert.equal(stats.discovered, 1);
    assert.equal(stats.candidates, 1);
    assert.equal(stats.discoveryComplete, true);
    assert.notEqual(
      h.cursors.get(ON_MARKET_DISCOVER_CURSOR),
      "2026-09-20T00:00:00Z",
    );
    console.log("[7] Discovery candidate is verified individually before a write... PASS");
  }

  {
    const h = harness({
      count: 0,
      byKey: [listing("DISC")],
      discover() {
        return { ok: true, listingKeys: ["DISC"], nextPath: "Property?$skip=100" };
      },
      fetch: () => {
        throw new Error("incomplete discovery must not verify");
      },
    });
    h.cursors.set(ON_MARKET_DISCOVER_CURSOR, "2026-09-20T00:00:00Z");
    const stats = await runOnMarketReconciliation(h.deps, {
      mode: "full",
      maxDiscoverPages: 1,
      rotationDays: 7,
      allowlist: ["Toronto"],
    });
    assert.equal(h.discoverCalls.length, 1);
    assert.equal(h.fetched.length, 0);
    assert.equal(h.applied.length, 0);
    assert.equal(stats.discoveryComplete, false);
    assert.equal(h.cursors.get(ON_MARKET_DISCOVER_CURSOR), "2026-09-20T00:00:00Z");
    console.log("[8] Incomplete discovery does not write and keeps its cursor... PASS");
  }

  {
    const nominee = listing("SOLDAT", { soldAt: new Date("2026-09-01T00:00:00Z") });
    const h = harness({
      count: 0,
      soldAt: [nominee],
      discover: async () => ({ ok: true, listingKeys: [], nextPath: null }),
      fetch: () => ({
        ok: true,
        row: property("SOLDAT", { StandardStatus: "Closed" }),
      }),
    });
    h.cursors.set(ON_MARKET_DISCOVER_CURSOR, "2026-09-20T00:00:00Z");
    const stats = await runOnMarketReconciliation(h.deps, {
      mode: "full",
      maxDiscoverPages: 5,
      rotationDays: 7,
      allowlist: ["Toronto"],
    });
    assert.deepEqual(h.fetched, ["SOLDAT"]);
    assert.equal(h.applied[0]?.status, "SOLD");
    assert.equal(stats.candidates, 1);
    console.log("[9] ACTIVE + soldAt is nominated and verified... PASS");
  }

  {
    const row = listing("SAME");
    const unchanged = await rotateOne(row, {
      ok: true,
      row: property("SAME", { StandardStatus: "Active", TransactionType: "For Sale" }),
    });
    assert.equal(unchanged.applied.length, 0);
    assert.equal(unchanged.pushed.length, 0);

    const changed = await rotateOne(listing("CHG"), {
      ok: true,
      row: property("CHG", {
        StandardStatus: "Closed",
        ClosePrice: 500000,
        PurchaseContractDate: "2026-09-01",
      }),
    });
    assert.equal(changed.applied.length, 1);
    assert.equal(changed.applied[0]?.clearSold, false);
    assert.equal(changed.pushed.length, 1);
    console.log("[10] Unchanged verification skips writes; a change updates Neon and Typesense... PASS");
  }

  {
    let fail = true;
    const h = harness({
      rows: [listing("TS")],
      count: 1,
      pushOk: () => {
        const ok = !fail;
        fail = false;
        return ok;
      },
      fetch: () => ({
        ok: true,
        row: property("TS", { StandardStatus: "Expired" }),
      }),
      discover: async () => ({ ok: true, listingKeys: [], nextPath: null }),
    });
    h.cursors.set(ON_MARKET_DISCOVER_CURSOR, "2026-09-20T00:00:00Z");
    const first = await runOnMarketReconciliation(h.deps, {
      mode: "full",
      maxDiscoverPages: 5,
      rotationDays: 7,
      rotationBudgetOverride: 1,
      allowlist: ["Toronto"],
    });
    assert.equal(first.typesenseFailed, 1);
    assert.equal(first.expired, 1);
    assert.equal(h.cursors.get(ON_MARKET_ROTATE_CURSOR), "TS");
    const retry = JSON.parse(
      h.cursors.get(ON_MARKET_TYPESENSE_RETRY_CURSOR) ?? "[]",
    ) as string[];
    assert.deepEqual(retry, ["TS"]);
    const fetchesAfter = h.fetched.length;
    const second = await runOnMarketReconciliation(h.deps, {
      mode: "full",
      maxDiscoverPages: 5,
      rotationDays: 7,
      rotationBudgetOverride: 1,
      allowlist: ["Toronto"],
    });
    assert.equal(h.fetched.length, fetchesAfter);
    assert.equal(h.pushed.filter((id) => id === "TS").length, 2);
    assert.equal(h.cursors.get(ON_MARKET_TYPESENSE_RETRY_CURSOR), "[]");
    assert.equal(second.typesenseFailed, 0);
    console.log("[11] Typesense failure stays on the retry cursor... PASS");
  }

  {
    const rows = [listing("a"), listing("b"), listing("c")];
    let blockC = true;
    const h = harness({
      rows,
      count: 3,
      fetch(listingKey) {
        if (listingKey === "c" && blockC) {
          blockC = false;
          return { ok: false, kind: "rate_limited" };
        }
        return { ok: true, row: property(listingKey, { StandardStatus: "Active" }) };
      },
      discover: async () => ({ ok: true, listingKeys: [], nextPath: null }),
    });
    h.cursors.set(ON_MARKET_DISCOVER_CURSOR, "2026-09-20T00:00:00Z");
    const first = await runOnMarketReconciliation(h.deps, {
      mode: "full",
      maxDiscoverPages: 5,
      rotationDays: 7,
      rotationBudgetOverride: 3,
      allowlist: ["Toronto"],
    });
    assert.equal(h.cursors.get(ON_MARKET_ROTATE_CURSOR), "b");
    assert.equal(first.rotationChecked, 2);
    assert.equal(first.rateLimited, 1);
    assert.equal(h.fetched[2], "c");
    const fetchedBeforeResume = h.fetched.length;
    const second = await runOnMarketReconciliation(h.deps, {
      mode: "full",
      maxDiscoverPages: 5,
      rotationDays: 7,
      rotationBudgetOverride: 1,
      allowlist: ["Toronto"],
    });
    assert.equal(h.fetched[fetchedBeforeResume], "c");
    assert.equal(second.rateLimited, 0);
    assert.equal(second.rotationChecked, 1);
    assert.equal(h.cursors.get(ON_MARKET_ROTATE_CURSOR), "c");
    console.log("[12] Rotation resumes after a 429 without skipping the key... PASS");
  }

  {
    const rows = Array.from({ length: 10 }, (_, i) =>
      listing(String(i).padStart(2, "0")),
    );
    const h = harness({
      rows,
      count: 10,
      fetch: (listingKey) => ({
        ok: true,
        row: property(listingKey, { StandardStatus: "Active" }),
      }),
      discover: async () => ({ ok: true, listingKeys: [], nextPath: null }),
    });
    h.cursors.set(ON_MARKET_DISCOVER_CURSOR, "2026-09-20T00:00:00Z");
    const stats = await runOnMarketReconciliation(h.deps, {
      mode: "full",
      maxDiscoverPages: 5,
      rotationDays: 5,
      allowlist: ["Toronto"],
    });
    assert.equal(stats.rotationBudget, 2);
    assert.equal(stats.rotationChecked, 2);
    assert.equal(h.fetched.length, 2);
    assert.equal(h.cursors.get(ON_MARKET_ROTATE_CURSOR), "01");
    console.log("[13] Daily rotation budget is ceil(count / days)... PASS");
  }

  {
    const blocked = listing("P", { organizationId: "other-tenant" });
    const result = await rotateOne(blocked, {
      ok: true,
      row: property("P", { StandardStatus: "Closed" }),
    });
    assert.equal(result.applied.length, 0);
    assert.equal(result.pushed.length, 0);
    assert.equal(result.stats.unresolved, 1);
    assert.equal(blocked.status, "ACTIVE");

    const outside = listing("K", { city: "Kingston" });
    const inside = listing("T", { city: "Toronto" });
    const h = harness({
      rows: [outside, inside],
      count: 1,
      fetch: (listingKey) => ({
        ok: true,
        row: property(listingKey, { StandardStatus: "Active" }),
      }),
      discover: async () => ({ ok: true, listingKeys: [], nextPath: null }),
    });
    h.cursors.set(ON_MARKET_DISCOVER_CURSOR, "2026-09-20T00:00:00Z");
    await runOnMarketReconciliation(h.deps, {
      mode: "full",
      maxDiscoverPages: 5,
      rotationDays: 7,
      rotationBudgetOverride: 1,
      allowlist: ["Toronto"],
    });
    assert.deepEqual(h.fetched, ["T"]);
    assert.equal(listingEligibleForReconcile(outside, ["Toronto"]), false);
    assert.equal(listingEligibleForReconcile(listing("M", { isMock: true }), ["Toronto"]), false);
    assert.equal(
      listingEligibleForReconcile(listing("N", { dataSource: "fsbo" }), ["Toronto"]),
      false,
    );
    console.log("[14] Allowlist, mock, non-MLS, and provenance conflicts do not write... PASS");
  }

  {
    const h = harness({});
    let cursorReads = 0;
    h.deps.getCursor = async () => {
      cursorReads += 1;
      return null;
    };
    const stats = await runOnMarketReconciliation(h.deps, {
      mode: "fast",
      maxDiscoverPages: 5,
      rotationDays: 7,
    });
    assert.equal(cursorReads, 0);
    assert.deepEqual(stats, emptyOnMarketReconcileStats());
    console.log("[15] Fast sync does not touch reconcile cursors... PASS");
  }

  {
    const path = buildDiscoveryPath("2026-09-21T00:00:00Z");
    assert.ok(path.startsWith("Property?$select=ListingKey&"));
    assert.ok(decodeURIComponent(path).includes("ModificationTimestamp ge "));
    assert.ok(decodeURIComponent(path).includes("StandardStatus eq 'Closed'"));
    assert.ok(!decodeURIComponent(path).includes("City eq"));
    assert.equal(ON_MARKET_DISCOVER_CURSOR, "OnMarketDiscover");
    assert.equal(ON_MARKET_ROTATE_CURSOR, "OnMarketRotate");
    assert.notEqual(ON_MARKET_DISCOVER_CURSOR, "Property");
    console.log("[16] Discovery query is ListingKey-only and has no city OR... PASS");
  }

  {
    const dated = (
      patch: PropTxProperty,
    ): PropTxProperty =>
      property("H", {
        ListPrice: 800000,
        ListingContractDate: "2026-08-01T00:00:00.000Z",
        ModificationTimestamp: "2026-09-01T00:00:00.000Z",
        ...patch,
      });
    const cases: Array<{
      label: string;
      patch: PropTxProperty;
      status: StatusUpdate["status"];
      event: string;
      visibility: "public" | "restricted";
    }> = [
      {
        label: "sold",
        patch: { StandardStatus: "Closed", TransactionType: "For Sale", ClosePrice: 900000 },
        status: "SOLD",
        event: "Sold",
        visibility: "restricted",
      },
      {
        label: "leased",
        patch: { MlsStatus: "Leased", TransactionType: "For Lease", ClosePrice: 3200 },
        status: "LEASED",
        event: "Leased",
        visibility: "restricted",
      },
      {
        label: "expired",
        patch: { StandardStatus: "Expired" },
        status: "EXPIRED",
        event: "Expired",
        visibility: "public",
      },
      {
        label: "terminated",
        patch: { MlsStatus: "Terminated" },
        status: "TERMINATED",
        event: "Terminated",
        visibility: "public",
      },
      {
        label: "suspended",
        patch: { StandardStatus: "Suspended" },
        status: "SUSPENDED",
        event: "Suspended",
        visibility: "public",
      },
      {
        label: "sold conditional",
        patch: { StandardStatus: "Active Under Contract", TransactionType: "For Sale" },
        status: "SOLD_CONDITIONAL",
        event: "Sold Conditional",
        visibility: "public",
      },
      {
        label: "leased conditional",
        patch: { MlsStatus: "Leased Conditional", TransactionType: "For Lease" },
        status: "SOLD_CONDITIONAL",
        event: "Leased Conditional",
        visibility: "public",
      },
    ];
    for (const item of cases) {
      const row = dated(item.patch);
      const events = reconcileStatusHistoryEvents(item.status, row);
      assert.equal(events.length, 1, item.label);
      assert.equal(events[0]?.event, item.event);
      assert.equal(events[0]?.visibility, item.visibility);
      assert.equal(events[0]?.note, `synthetic:${item.event}`);
      const db = memoryReconcileDb();
      const listingRow = listing("H", {
        transactionType: item.status === "LEASED" ? "LEASE" : "SALE",
      });
      const first = await commitReconciledListingStatus(
        listingRow,
        {
          status: item.status,
          transactionType: listingRow.transactionType,
          soldAt: item.status === "SOLD" || item.status === "LEASED" ? new Date("2026-09-01T00:00:00.000Z") : null,
          soldPrice: typeof item.patch.ClosePrice === "number" ? item.patch.ClosePrice : null,
          clearSold: item.status !== "SOLD" && item.status !== "LEASED",
          updatedAtMls: new Date("2026-09-01T00:00:00.000Z"),
        },
        row,
        db,
      );
      assert.equal(first, "applied", item.label);
      assert.equal(db.history.length, 1, item.label);
      assert.equal(db.listings.get("H"), item.status);
      const second = await commitReconciledListingStatus(
        listingRow,
        {
          status: item.status,
          transactionType: listingRow.transactionType,
          soldAt: null,
          soldPrice: null,
          clearSold: item.status !== "SOLD" && item.status !== "LEASED",
          updatedAtMls: new Date("2026-09-01T00:00:00.000Z"),
        },
        row,
        db,
      );
      assert.equal(second, "applied", item.label);
      assert.equal(db.history.length, 1, `${item.label} duplicate`);
    }

    const preserved = memoryReconcileDb();
    preserved.history.push({
      id: "prior-sale",
      listingId: "H",
      event: "Sold",
      price: 900000,
      originalPrice: null,
      contractDate: new Date("2026-08-01T00:00:00.000Z"),
      lastUpdatedAt: new Date("2026-09-01T00:00:00.000Z"),
      visibility: "restricted",
      note: "synthetic:Sold",
    });
    preserved.history.push({
      id: "prior-price",
      listingId: "H",
      event: "Price Change",
      price: 850000,
      originalPrice: 900000,
      contractDate: new Date("2026-08-01T00:00:00.000Z"),
      lastUpdatedAt: new Date("2026-08-15T00:00:00.000Z"),
      visibility: "restricted",
      note: "synthetic:Price Change",
    });
    const kept = await commitReconciledListingStatus(
      listing("H"),
      {
        status: "SOLD",
        transactionType: "SALE",
        soldAt: new Date("2026-09-01T00:00:00.000Z"),
        soldPrice: null,
        clearSold: false,
        updatedAtMls: new Date("2026-09-01T00:00:00.000Z"),
      },
      dated({ StandardStatus: "Closed", TransactionType: "For Sale", ListPrice: 800000 }),
      preserved,
    );
    assert.equal(kept, "applied");
    assert.equal(preserved.history.length, 2);
    const keptSold = preserved.history.find((row) => row.note === "synthetic:Sold");
    assert.equal(keptSold?.price, 900000);
    assert.equal(keptSold?.contractDate.toISOString(), "2026-08-01T00:00:00.000Z");
    assert.equal(keptSold?.lastUpdatedAt?.toISOString(), "2026-09-01T00:00:00.000Z");
    assert.equal(preserved.history.find((row) => row.note === "synthetic:Price Change")?.price, 850000);

    const firmDates = memoryReconcileDb();
    firmDates.history.push({
      id: "prior-sale",
      listingId: "H",
      event: "Sold",
      price: 900000,
      originalPrice: null,
      contractDate: new Date("2026-06-01T00:00:00.000Z"),
      lastUpdatedAt: new Date("2026-06-15T00:00:00.000Z"),
      visibility: "restricted",
      note: "synthetic:Sold",
    });
    await commitReconciledListingStatus(
      listing("H"),
      {
        status: "SOLD",
        transactionType: "SALE",
        soldAt: new Date("2026-09-01T00:00:00.000Z"),
        soldPrice: null,
        clearSold: false,
        updatedAtMls: new Date("2026-09-01T00:00:00.000Z"),
      },
      dated({ StandardStatus: "Closed", TransactionType: "For Sale", ListPrice: 800000 }),
      firmDates,
    );
    const untouched = firmDates.history.find((row) => row.id === "prior-sale");
    assert.equal(untouched?.price, 900000);
    assert.equal(untouched?.contractDate.toISOString(), "2026-06-01T00:00:00.000Z");
    assert.equal(untouched?.lastUpdatedAt?.toISOString(), "2026-06-15T00:00:00.000Z");

    const replaced = memoryReconcileDb();
    replaced.history.push({
      id: "prior-sale",
      listingId: "H",
      event: "Sold",
      price: 900000,
      originalPrice: null,
      contractDate: new Date("2026-08-01T00:00:00.000Z"),
      lastUpdatedAt: new Date("2026-09-01T00:00:00.000Z"),
      visibility: "restricted",
      note: "synthetic:Sold",
    });
    await commitReconciledListingStatus(
      listing("H"),
      {
        status: "SOLD",
        transactionType: "SALE",
        soldAt: new Date("2026-09-01T00:00:00.000Z"),
        soldPrice: 910000,
        clearSold: false,
        updatedAtMls: new Date("2026-09-01T00:00:00.000Z"),
      },
      dated({
        StandardStatus: "Closed",
        TransactionType: "For Sale",
        ClosePrice: 910000,
        CloseDate: "2026-07-20T00:00:00.000Z",
      }),
      replaced,
    );
    const replacedSold = replaced.history.find((row) => row.id === "prior-sale");
    assert.equal(replacedSold?.price, 910000);
    assert.equal(replacedSold?.lastUpdatedAt?.toISOString(), "2026-07-20T00:00:00.000Z");

    const bareDb = memoryReconcileDb();
    bareDb.history.push({
      id: "kept-sale",
      listingId: "BARE",
      event: "Sold",
      price: 900000,
      originalPrice: null,
      contractDate: new Date("2026-06-01T00:00:00.000Z"),
      lastUpdatedAt: new Date("2026-06-15T00:00:00.000Z"),
      visibility: "restricted",
      note: "synthetic:Sold",
    });
    const undated = await commitReconciledListingStatus(
      listing("BARE"),
      {
        status: "SOLD",
        transactionType: "SALE",
        soldAt: null,
        soldPrice: null,
        clearSold: false,
        updatedAtMls: null,
      },
      property("BARE", { StandardStatus: "Closed" }),
      bareDb,
    );
    assert.equal(undated, "unresolved_missing_history");
    assert.equal(bareDb.listings.size, 0);
    assert.equal(bareDb.history.length, 1);
    assert.equal(bareDb.history[0]?.contractDate.toISOString(), "2026-06-01T00:00:00.000Z");
    assert.equal(bareDb.history[0]?.lastUpdatedAt?.toISOString(), "2026-06-15T00:00:00.000Z");

    const failedUpdate = memoryReconcileDb({ fail: "listing" });
    const updateResult = await commitReconciledListingStatus(
      listing("H"),
      {
        status: "EXPIRED",
        transactionType: "SALE",
        soldAt: null,
        soldPrice: null,
        clearSold: true,
        updatedAtMls: new Date("2026-09-01T00:00:00.000Z"),
      },
      dated({ StandardStatus: "Expired" }),
      failedUpdate,
    );
    assert.equal(updateResult, "write_failed");
    assert.equal(failedUpdate.history.length, 0);
    assert.equal(failedUpdate.listings.get("H"), undefined);

    const failedHistory = memoryReconcileDb({ fail: "history" });
    const historyResult = await commitReconciledListingStatus(
      listing("H"),
      {
        status: "TERMINATED",
        transactionType: "SALE",
        soldAt: null,
        soldPrice: null,
        clearSold: true,
        updatedAtMls: new Date("2026-09-01T00:00:00.000Z"),
      },
      dated({ MlsStatus: "Terminated" }),
      failedHistory,
    );
    assert.equal(historyResult, "write_failed");
    assert.equal(failedHistory.history.length, 0);
    assert.equal(failedHistory.listings.get("H"), undefined);

    const stopped = await rotateOne(listing("A"), { ok: false, kind: "not_found" });
    assert.equal(stopped.applied.length, 0);
    const throttled = await rotateOne(listing("A"), { ok: false, kind: "rate_limited" });
    assert.equal(throttled.applied.length, 0);
    assert.equal(throttled.stats.rateLimited, 1);
    const timedOut = await rotateOne(listing("A"), { ok: false, kind: "timeout" });
    assert.equal(timedOut.applied.length, 0);
    assert.equal(timedOut.stats.transient, 1);
    const unknown = await rotateOne(listing("A"), {
      ok: true,
      row: property("A", { StandardStatus: "Coming Soon" }),
    });
    assert.equal(unknown.applied.length, 0);
    assert.equal(reconcileStatusHistoryEvents("ACTIVE", dated({ StandardStatus: "Active" })).length, 0);

    const live = listing("A");
    const blockedWrite = await rotateOne(live, {
      ok: true,
      row: property("A", {
        StandardStatus: "Expired",
        ListPrice: 800000,
        ListingContractDate: "2026-08-01T00:00:00.000Z",
        ModificationTimestamp: "2026-09-01T00:00:00.000Z",
      }),
    }, {
      applyStatus: async () => "write_failed",
    });
    assert.equal(blockedWrite.stats.transient, 1);
    assert.equal(blockedWrite.stats.expired, 0);
    assert.equal(blockedWrite.pushed.length, 0);
    assert.equal(blockedWrite.cursors.get(ON_MARKET_ROTATE_CURSOR), undefined);
    assert.equal(live.status, "ACTIVE");

    const repeat = listing("ONCE");
    const repeatRow = property("ONCE", {
      StandardStatus: "Expired",
      ListPrice: 800000,
      ListingContractDate: "2026-08-01T00:00:00.000Z",
      ModificationTimestamp: "2026-09-01T00:00:00.000Z",
    });
    const firstPass = await rotateOne(repeat, {
      ok: true,
      row: repeatRow,
    });
    assert.equal(firstPass.applied.length, 1);
    const secondPass = await rotateOne(repeat, {
      ok: true,
      row: repeatRow,
    });
    assert.equal(secondPass.applied.length, 0);
    assert.equal(secondPass.fetched.includes("ONCE"), false);

    console.log("[18] Authoritative transitions record one history row and roll back failed writes... PASS");
  }

  {
    const bareFeed = property("C13076944", { StandardStatus: "Closed" });
    const kept = listing("C13076944", { soldAt: new Date("2026-06-01T00:00:00.000Z"), soldPrice: 900000 });
    const missingDb = memoryReconcileDb();
    missingDb.history.push({
      id: "kept-sale",
      listingId: kept.id,
      event: "Sold",
      price: 900000,
      originalPrice: null,
      contractDate: new Date("2026-06-01T00:00:00.000Z"),
      lastUpdatedAt: new Date("2026-06-15T00:00:00.000Z"),
      visibility: "restricted",
      note: "synthetic:Sold",
    });
    const missing = await rotateOne(kept, { ok: true, row: bareFeed }, {
      applyStatus: (row, update, feed) =>
        commitReconciledListingStatus(row, update, feed, missingDb),
    });
    assert.equal(missing.stats.unresolved, 1);
    assert.equal(missing.stats.transient, 0);
    assert.equal(missing.stats.rotationChecked, 1);
    assert.equal(missing.stats.sold, 0);
    assert.deepEqual(missing.stats.unresolvedListings, [
      { listingKey: "C13076944", reason: "missing_history" },
    ]);
    assert.equal(missing.cursors.get(ON_MARKET_ROTATE_CURSOR), "C13076944");
    assert.equal(missingDb.listings.size, 0);
    assert.equal(missingDb.history.length, 1);
    assert.equal(missingDb.history[0]?.contractDate.toISOString(), "2026-06-01T00:00:00.000Z");
    assert.equal(kept.status, "ACTIVE");
    assert.equal(kept.soldAt?.toISOString(), "2026-06-01T00:00:00.000Z");
    assert.equal(kept.soldPrice, 900000);

    const expiredFeed = property("DB", {
      StandardStatus: "Expired",
      ListPrice: 800000,
      ListingContractDate: "2026-08-01T00:00:00.000Z",
      ModificationTimestamp: "2026-09-01T00:00:00.000Z",
    });
    const failedDb = memoryReconcileDb({ fail: "listing" });
    const failedRow = listing("DB");
    const failed = await rotateOne(failedRow, { ok: true, row: expiredFeed }, {
      applyStatus: (row, update, feed) =>
        commitReconciledListingStatus(row, update, feed, failedDb),
    });
    assert.equal(failed.stats.transient, 1);
    assert.equal(failed.stats.unresolved, 0);
    assert.equal(failed.stats.rotationChecked, 0);
    assert.equal(failed.stats.unresolvedListings.length, 0);
    assert.equal(failed.cursors.get(ON_MARKET_ROTATE_CURSOR), undefined);
    assert.equal(failedDb.listings.size, 0);
    assert.equal(failedDb.history.length, 0);
    assert.equal(failedRow.status, "ACTIVE");
    assert.equal(failed.stats.discoveryComplete, false);

    const advanced = await rotateOne(listing("OK"), {
      ok: true,
      row: property("OK", {
        StandardStatus: "Expired",
        ListPrice: 800000,
        ListingContractDate: "2026-08-01T00:00:00.000Z",
        ModificationTimestamp: "2026-09-01T00:00:00.000Z",
      }),
    });
    assert.equal(advanced.stats.expired, 1);
    assert.equal(advanced.stats.transient, 0);
    assert.equal(advanced.cursors.get(ON_MARKET_ROTATE_CURSOR), "OK");
    assert.equal(advanced.applied.length, 1);

    for (const kind of ["rate_limited", "timeout", "server"] as const) {
      const stopped = await rotateOne(listing(`STOP-${kind}`), { ok: false, kind });
      assert.equal(stopped.cursors.get(ON_MARKET_ROTATE_CURSOR), undefined, kind);
      assert.equal(stopped.stats.rotationChecked, 0, kind);
      assert.equal(stopped.applied.length, 0, kind);
      if (kind === "rate_limited") assert.equal(stopped.stats.rateLimited, 1);
      else assert.equal(stopped.stats.transient, 1, kind);
    }

    const first = listing("A");
    const second = listing("B");
    const shared = memoryReconcileDb();
    const wrapped = harness({
      rows: [first, second],
      count: 2,
      fetch: (listingKey) =>
        listingKey === "A"
          ? { ok: true, row: property("A", { StandardStatus: "Closed" }) }
          : { ok: true, row: property("B", { StandardStatus: "Active" }) },
      applyStatus: (row, update, feed) =>
        commitReconciledListingStatus(row, update, feed, shared),
      discover: () => ({ ok: true, listingKeys: ["DISC"], nextPath: null }),
      byKey: [],
    });
    wrapped.cursors.set(ON_MARKET_DISCOVER_CURSOR, "2026-09-20T00:00:00Z");
    const firstPass = await runOnMarketReconciliation(wrapped.deps, {
      mode: "full",
      maxDiscoverPages: 5,
      rotationDays: 7,
      rotationBudgetOverride: 2,
      allowlist: ["Toronto"],
    });
    assert.equal(firstPass.unresolved, 1);
    assert.equal(firstPass.transient, 0);
    assert.equal(firstPass.discoveryComplete, true);
    assert.equal(wrapped.discoverCalls.length, 1);
    assert.equal(wrapped.cursors.get(ON_MARKET_ROTATE_CURSOR), "B");
    assert.equal(shared.listings.size, 0);
    assert.equal(shared.history.length, 0);
    assert.equal(first.status, "ACTIVE");

    const secondPass = await runOnMarketReconciliation(wrapped.deps, {
      mode: "full",
      maxDiscoverPages: 5,
      rotationDays: 7,
      rotationBudgetOverride: 1,
      allowlist: ["Toronto"],
    });
    assert.equal(secondPass.unresolved, 1);
    assert.equal(secondPass.rotationChecked, 1);
    assert.deepEqual(wrapped.fetched.filter((key) => key === "A"), ["A", "A"]);
    assert.equal(secondPass.transient, 0);

    console.log("[19] Missing history advances; a database failure still stops rotation... PASS");
  }

  {
    const syncTs = read("src/lib/proptx/sync.ts");
    const reconcileTs = read("src/lib/proptx/mls-on-market-reconcile.ts");
    const fastStart = syncTs.indexOf("async function runMlsFastPropertyPasses");
    const fastEnd = syncTs.indexOf("export async function runPropTxMlsSync");
    const fastFn = syncTs.slice(fastStart, fastEnd);
    const runStart = syncTs.indexOf("export async function runPropTxMlsSync");
    const runEnd = syncTs.indexOf("function emptyStats");
    const runFn = syncTs.slice(runStart, runEnd);
    assert.ok(!fastFn.includes("executeOnMarketReconciliation"));
    assert.ok(!fastFn.includes("OnMarketDiscover"));
    assert.ok(!fastFn.includes("OnMarketRotate"));
    assert.ok(!fastFn.includes("setCursor"));
    assert.ok(runFn.includes('process.env.MLS_ON_MARKET_RECONCILE === "1"'));
    assert.ok(runFn.includes("executeOnMarketReconciliation"));
    assert.ok(runFn.includes("if (!isFast && process.env.MLS_ON_MARKET_RECONCILE"));
    assert.ok(runFn.includes("await syncProperties("));
    assert.ok(runFn.includes("await syncSoldAtBackfill"));
    assert.ok(runFn.includes("await syncMediaBackfill"));
    assert.ok(!runFn.includes("fastUnchangedSkip"));
    assert.ok(reconcileTs.includes('orderBy: { listingKey: "asc" }'));
    assert.ok(reconcileTs.includes("mapSyntheticHistoryFromProperty"));
    assert.ok(reconcileTs.includes("commitReconciledListingStatus"));
    assert.ok(!reconcileTs.includes("listingHistory.deleteMany"));
    assert.ok(!reconcileTs.includes("orderBy: { updatedAtMls"));
    assert.ok(!reconcileTs.includes("geocodeListing"));
    assert.ok(!reconcileTs.includes("fetchRawPropertyMedia"));
    assert.ok(!reconcileTs.includes("PropertyRooms"));
    assert.ok(!reconcileTs.includes('setCursor(RESOURCE_PROPERTY'));
    assert.ok(!reconcileTs.includes('"Property"'));
    const fastPlist = read("scripts/mac/com.houzzat.mls-fast-sync.plist");
    const fullPlist = read("scripts/mac/com.houzzat.mls-sync.plist");
    assert.ok(fastPlist.includes("<integer>600</integer>"));
    assert.ok(fullPlist.includes("<integer>3600</integer>"));
    assert.ok(!fastPlist.includes("mls-on-market-reconcile"));
    assert.ok(!fullPlist.includes("MLS_ON_MARKET_RECONCILE"));
    console.log("[17] Property cursor and Fast sync stay untouched; Full sync gate is opt-in... PASS");
  }

  console.log("\nMLS on-market reconcile selftest: PASS\n");
}

type MemoryHistory = {
  id: string;
  listingId: string;
  event: string;
  price: number | null;
  originalPrice: number | null;
  contractDate: Date;
  lastUpdatedAt: Date | null;
  visibility: string;
  note: string | null;
};

function memoryReconcileDb(options?: {
  fail?: "listing" | "history";
}): ReconcileWriteDb & {
  history: MemoryHistory[];
  listings: Map<string, string>;
} {
  const history: MemoryHistory[] = [];
  const listings = new Map<string, string>();
  let seq = 0;
  return {
    history,
    listings,
    async $transaction(fn) {
      const historySnap = history.map((row) => ({
        ...row,
        contractDate: new Date(row.contractDate),
        lastUpdatedAt: row.lastUpdatedAt ? new Date(row.lastUpdatedAt) : null,
      }));
      const listingSnap = new Map(listings);
      const tx: ReconcileWriteClient = {
        listing: {
          async update({ where, data }) {
            if (options?.fail === "listing") throw new Error("listing write failed");
            const status = data.status;
            if (typeof status !== "string") throw new Error("status missing");
            listings.set(where.id, status);
          },
        },
        listingHistory: {
          async findFirst({ where }) {
            return (
              history.find(
                (row) => row.listingId === where.listingId && row.note === where.note,
              ) ?? null
            );
          },
          async create({ data }) {
            if (options?.fail === "history") throw new Error("history write failed");
            const note = typeof data.note === "string" ? data.note : null;
            const event = typeof data.event === "string" ? data.event : "";
            const visibility = typeof data.visibility === "string" ? data.visibility : "";
            history.push({
              id: `h${(seq += 1)}`,
              listingId: data.listingId,
              event,
              price: typeof data.price === "number" ? data.price : null,
              originalPrice: typeof data.originalPrice === "number" ? data.originalPrice : null,
              contractDate: data.contractDate instanceof Date ? data.contractDate : new Date(String(data.contractDate)),
              lastUpdatedAt: data.lastUpdatedAt instanceof Date ? data.lastUpdatedAt : null,
              visibility,
              note,
            });
          },
          async update({ where, data }) {
            const row = history.find((item) => item.id === where.id);
            if (!row) throw new Error("missing history");
            if (typeof data.event === "string") row.event = data.event;
            if (typeof data.price === "number" || data.price === null) row.price = data.price;
            if (typeof data.originalPrice === "number" || data.originalPrice === null) {
              row.originalPrice = data.originalPrice;
            }
            if (data.contractDate instanceof Date) row.contractDate = data.contractDate;
            if (data.lastUpdatedAt instanceof Date || data.lastUpdatedAt === null) {
              row.lastUpdatedAt = data.lastUpdatedAt;
            }
            if (typeof data.visibility === "string") row.visibility = data.visibility;
            if (typeof data.note === "string") row.note = data.note;
          },
        },
      };
      try {
        return await fn(tx);
      } catch (err) {
        history.splice(0, history.length, ...historySnap);
        listings.clear();
        for (const [key, value] of listingSnap) listings.set(key, value);
        throw err;
      }
    },
  };
}

function classifyAuthoritativeIgnoresDefault(): ListingStatus | null {
  const result = classifyVowProperty(
    "K",
    property("K", { ContractStatus: "Something Else" }),
  );
  return result.kind === "recognized" ? result.status : null;
}

main().catch((err) => {
  console.error(err);
  process.exitCode = 1;
});
