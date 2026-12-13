/**
 * Behavioural regression for CMA candidate retrieval.
 * Proves sold rows survive a pool that would be consumed by active listings
 * under PostgreSQL NULLS FIRST ordering.
 */

import assert from "node:assert/strict";
import {
  dedupeCivicHistory,
  nullsFirstSoldAtTake,
  selectCompetitionCandidates,
  selectSoldCandidates,
  soldWindow,
  type SaleCandidate,
} from "../../../src/lib/cma/candidate-pool.ts";
import {
  memberCanReadCma,
  workspaceScopedCmaFilter,
} from "../../../src/lib/cma/membership.ts";

const SUBJECT = { lat: 43.65, lng: -79.38, mls: "S100" };
const NOW = new Date("2026-12-13T12:00:00.000Z");

function row(partial: Partial<SaleCandidate> & Pick<SaleCandidate, "mlsNumber" | "status">): SaleCandidate {
  return {
    transactionType: "SALE",
    dataSource: "mls",
    soldPrice: null,
    soldAt: null,
    updatedAtMls: NOW,
    lat: SUBJECT.lat,
    lng: SUBJECT.lng,
    beds: 3,
    addressLine: `${partial.mlsNumber} Main St`,
    unitNumber: null,
    propertyType: "DETACHED",
    ...partial,
  };
}

function selection(maxKm: number, maxSoldAgeDays: number) {
  const bounds = soldWindow({
    now: NOW,
    maxSoldAgeDays,
    lat: SUBJECT.lat,
    lng: SUBJECT.lng,
    maxKm,
  });
  return {
    subjectMls: SUBJECT.mls,
    excludeMls: [],
    propertyTypes: ["DETACHED"],
    subjectBeds: 3,
    box: bounds.box,
    soldSince: bounds.soldSince,
    soldLimit: 160,
    competitionLimit: 40,
  };
}

function run() {
  console.log("\n=== CMA CANDIDATE POOL ===\n");

  const active = Array.from({ length: 220 }, (_, index) =>
    row({
      mlsNumber: `A${index}`,
      status: "ACTIVE",
      soldAt: null,
      soldPrice: null,
      updatedAtMls: new Date(NOW.getTime() - index * 60_000),
      addressLine: `${index} Active St`,
    }),
  );
  const eligibleSold = Array.from({ length: 8 }, (_, index) =>
    row({
      mlsNumber: `SOLD${index}`,
      status: "SOLD",
      soldPrice: 900_000 + index * 10_000,
      soldAt: new Date(NOW.getTime() - (index + 1) * 24 * 60 * 60 * 1000),
      addressLine: `${index} Sold Ave`,
    }),
  );
  const undatedSold = [
    row({
      mlsNumber: "UNDATED",
      status: "SOLD",
      soldPrice: 800_000,
      soldAt: null,
      addressLine: "1 Undated Rd",
    }),
  ];
  const unpaidSold = [
    row({
      mlsNumber: "NOPRICE",
      status: "SOLD",
      soldPrice: 0,
      soldAt: new Date(NOW.getTime() - 2 * 24 * 60 * 60 * 1000),
      addressLine: "2 No Price Rd",
    }),
  ];
  const leased = [
    row({
      mlsNumber: "LEASE1",
      status: "LEASED",
      transactionType: "LEASE",
      soldPrice: 3500,
      soldAt: new Date(NOW.getTime() - 24 * 60 * 60 * 1000),
      addressLine: "3 Lease Rd",
    }),
  ];

  console.log("[1] Active null sold dates cannot crowd out dated sold rows...");
  {
    const mixed = [...active, ...eligibleSold, ...undatedSold, ...unpaidSold, ...leased];
    const broken = nullsFirstSoldAtTake(mixed, 200, (item) => item.soldAt);
    assert.equal(broken.some((item) => item.status === "SOLD"), false);
    const sold = selectSoldCandidates(mixed, selection(1.5, 90));
    assert.equal(sold.length, eligibleSold.length);
    assert.deepEqual(
      sold.map((item) => item.mlsNumber),
      eligibleSold.map((item) => item.mlsNumber),
    );
    assert.ok(sold.every((item) => item.soldPrice != null && item.soldPrice > 0));
    assert.ok(sold.every((item) => item.soldAt != null));
    assert.equal(sold.some((item) => item.mlsNumber === "UNDATED"), false);
    assert.equal(sold.some((item) => item.mlsNumber === "NOPRICE"), false);
    assert.equal(sold.some((item) => item.transactionType === "LEASE"), false);
    assert.equal(sold.some((item) => item.status === "LEASED"), false);
    console.log("  -> PASS");
  }

  console.log("[2] Recent distant sales do not consume the local sold window...");
  {
    const distant = Array.from({ length: 160 }, (_, index) =>
      row({
        mlsNumber: `FAR${index}`,
        status: "SOLD",
        soldPrice: 1_200_000,
        soldAt: new Date(NOW.getTime() - 2 * 24 * 60 * 60 * 1000),
        lat: SUBJECT.lat + 0.05,
        lng: SUBJECT.lng,
        addressLine: `${index} Far St`,
      }),
    );
    const localOlder = Array.from({ length: 4 }, (_, index) =>
      row({
        mlsNumber: `LOCAL${index}`,
        status: "SOLD",
        soldPrice: 950_000,
        soldAt: new Date(NOW.getTime() - 120 * 24 * 60 * 60 * 1000),
        addressLine: `${index} Local St`,
      }),
    );
    const tight = selectSoldCandidates(
      [...distant, ...localOlder],
      selection(1.5, 90),
    );
    assert.equal(tight.length, 0);
    const localPass = selectSoldCandidates(
      [...distant, ...localOlder],
      selection(3, 180),
    );
    assert.deepEqual(
      localPass.map((item) => item.mlsNumber),
      localOlder.map((item) => item.mlsNumber),
    );
    const wideRecency = nullsFirstSoldAtTake(
      [...distant, ...localOlder],
      160,
      (item) => item.soldAt,
    );
    assert.equal(wideRecency.some((item) => item.mlsNumber.startsWith("LOCAL")), false);
    console.log("  -> PASS");
  }

  console.log("[3] Duplicate civic history counts once, competition stays separate...");
  {
    const input = selection(1.5, 90);
    const older = row({
      mlsNumber: "DUPOLD",
      status: "SOLD",
      soldPrice: 700_000,
      soldAt: new Date(NOW.getTime() - 20 * 24 * 60 * 60 * 1000),
      addressLine: "10 Repeat St",
    });
    const newer = row({
      mlsNumber: "DUPNEW",
      status: "SOLD",
      soldPrice: 740_000,
      soldAt: new Date(NOW.getTime() - 5 * 24 * 60 * 60 * 1000),
      addressLine: "10 Repeat St",
    });
    const activeDup = row({
      mlsNumber: "DUPACT",
      status: "ACTIVE",
      addressLine: "10 Repeat St",
    });
    const sold = selectSoldCandidates([older, newer, activeDup], input);
    const deduped = dedupeCivicHistory([...sold, activeDup]);
    assert.equal(deduped.filter((item) => item.status === "SOLD").length, 1);
    assert.equal(deduped[0]?.mlsNumber, "DUPNEW");
    assert.equal(deduped.some((item) => item.status === "ACTIVE"), false);
    const competition = selectCompetitionCandidates(
      [...active.slice(0, 50), newer],
      input,
    );
    assert.equal(competition.length, 40);
    assert.ok(competition.every((item) => item.status === "ACTIVE"));
    console.log("  -> PASS");
  }

  console.log("[4] Workspace membership stays bound to the requesting workspace...");
  {
    assert.equal(
      memberCanReadCma({ role: "AGENT", cmaAgentId: "agent-a", userId: "agent-b" }),
      false,
    );
    assert.equal(
      memberCanReadCma({ role: "AGENT", cmaAgentId: "agent-a", userId: "agent-a" }),
      true,
    );
    assert.equal(
      memberCanReadCma({ role: "OWNER", cmaAgentId: "agent-a", userId: "owner-1" }),
      true,
    );
    const filter = workspaceScopedCmaFilter({ id: "cma-1", workspaceId: "ws-a" });
    assert.equal(filter.workspaceId, "ws-a");
    assert.notEqual(filter.workspaceId, "ws-b");
    assert.equal(filter.id, "cma-1");
    console.log("  -> PASS");
  }

  console.log("\nCMA CANDIDATE POOL — ALL TESTS PASSED\n");
}

run();
