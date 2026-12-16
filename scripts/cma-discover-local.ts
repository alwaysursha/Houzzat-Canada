/**
 * Isolated discovery check. Refuses any database other than local houzzat_cma_e2e.
 */
import assert from "node:assert/strict";
import { prisma } from "../src/lib/prisma";
import { discoverStudioSubject } from "../src/lib/cma/studio-discover";

const url = new URL(process.env.DATABASE_URL ?? "");
if (url.hostname !== "127.0.0.1" || !url.pathname.endsWith("/houzzat_cma_e2e")) {
  throw new Error("Refusing to run outside the local houzzat_cma_e2e database.");
}

const stamp = new Date("2026-06-01T00:00:00Z");
const rows = [
  ["CMA-DISC-ACTIVE", "ACTIVE", "100 Active Court", null, 4, 3, 2100, 1998],
  ["CMA-DISC-SOLD", "SOLD", "200 Sold Court", null, 3, 2, 1600, 2004],
  ["CMA-DISC-EXPIRED", "EXPIRED", "300 Expired Court", null, 3, 2, null, null],
  ["CMA-DISC-UNIT-1", "ACTIVE", "500 Unit Road", "1", 2, 2, 900, 2018],
  ["CMA-DISC-UNIT-2", "SOLD", "500 Unit Road", "2", 2, 1, 880, 2018],
] as const;

async function main() {
  await prisma.listing.deleteMany({ where: { mlsNumber: { startsWith: "CMA-DISC-" } } });
  for (const [mlsNumber, status, addressLine, unitNumber, beds, baths, sqft, yearBuilt] of rows) {
    await prisma.listing.create({
      data: {
        mlsNumber,
        status,
        dataSource: "mls",
        propertyType: "TOWNHOUSE",
        listPrice: 500000,
        soldPrice: status === "SOLD" ? 490000 : null,
        beds,
        baths,
        sqft,
        yearBuilt,
        addressLine,
        unitNumber,
        city: "Kitchener",
        community: "Test Neighbourhood",
        lat: 43.45,
        lng: -80.4,
        description: "Synthetic CMA discovery fixture.",
        brokerageName: "Test Brokerage",
        listedAt: stamp,
        soldAt: status === "SOLD" ? stamp : null,
        updatedAtMls: stamp,
        isMock: true,
      },
    });
  }

  const active = await discoverStudioSubject({ query: "100 Active Court, Kitchener" });
  assert.equal(active.subject?.origin, "MLS");
  assert.equal(active.subject?.mlsNumber, "CMA-DISC-ACTIVE");
  assert.equal(active.subject?.beds, 4);
  assert.equal(active.subject?.sqft, 2100);
  assert.equal(active.subject?.location.quality, "mls");
  assert.equal(active.subject?.community, "Test Neighbourhood");

  const sold = await discoverStudioSubject({ query: "200 Sold Court, Kitchener" });
  assert.equal(sold.subject?.origin, "HISTORICAL");
  assert.equal(sold.subject?.history[0]?.status, "SOLD");
  assert.equal(sold.subject?.history[0]?.soldPrice, 490000);

  const expired = await discoverStudioSubject({ query: "300 Expired Court, Kitchener" });
  assert.equal(expired.subject?.mlsNumber, "CMA-DISC-EXPIRED");
  assert.equal(expired.subject?.sqft, null);
  assert.equal(expired.subject?.yearBuilt, null);
  assert.ok(expired.subject?.fields.some((field) => field.label === "Living area" && field.value == null));

  const units = await discoverStudioSubject({ query: "500 Unit Road, Kitchener" });
  assert.equal(units.ambiguous, true);
  assert.equal(units.subject, null);
  assert.equal(units.candidates.length, 2);

  const unit = await discoverStudioSubject({ query: "500 Unit Road unit 2, Kitchener" });
  assert.equal(unit.subject?.mlsNumber, "CMA-DISC-UNIT-2");

  await prisma.listing.create({
    data: {
      mlsNumber: "CMA-DISC-CURRENT",
      status: "ACTIVE",
      dataSource: "mls",
      propertyType: "TOWNHOUSE",
      listPrice: 710000,
      beds: 3,
      baths: 3,
      sqft: null,
      yearBuilt: null,
      addressLine: "600 History Court",
      city: "Kitchener",
      community: null,
      lat: 43.451,
      lng: -80.403,
      description: "Synthetic current cycle.",
      brokerageName: "Test Brokerage",
      listedAt: new Date("2026-11-01T00:00:00Z"),
      updatedAtMls: new Date("2026-11-01T00:00:00Z"),
      isMock: true,
      facts: null,
    },
  });
  await prisma.listing.create({
    data: {
      mlsNumber: "CMA-DISC-EARLIER",
      status: "SOLD",
      dataSource: "mls",
      propertyType: "TOWNHOUSE",
      listPrice: 650000,
      soldPrice: 640000,
      beds: 3,
      baths: 3,
      sqft: 1650,
      yearBuilt: 2017,
      addressLine: "600 History Court",
      city: "Kitchener",
      community: "History Neighbourhood",
      lat: 43.451,
      lng: -80.403,
      description: "Synthetic earlier cycle.",
      brokerageName: "Test Brokerage",
      listedAt: new Date("2018-05-01T00:00:00Z"),
      soldAt: new Date("2018-06-01T00:00:00Z"),
      updatedAtMls: new Date("2018-06-01T00:00:00Z"),
      isMock: true,
    },
  });
  await prisma.listing.create({
    data: {
      mlsNumber: "CMA-DISC-NEIGHBOUR",
      status: "SOLD",
      dataSource: "mls",
      propertyType: "DETACHED",
      listPrice: 900000,
      soldPrice: 880000,
      beds: 9,
      baths: 9,
      sqft: 9999,
      yearBuilt: 1990,
      addressLine: "601 History Court",
      city: "Kitchener",
      lat: 43.452,
      lng: -80.404,
      description: "Synthetic neighbour. Must not supply subject facts.",
      brokerageName: "Test Brokerage",
      listedAt: stamp,
      soldAt: stamp,
      updatedAtMls: stamp,
      isMock: true,
    },
  });

  const history = await discoverStudioSubject({ query: "600 History Court, Kitchener" });
  assert.equal(history.subject?.mlsNumber, "CMA-DISC-CURRENT");
  assert.equal(history.subject?.sqft, 1650);
  assert.equal(history.subject?.yearBuilt, 2017);
  assert.equal(history.subject?.beds, 3);
  assert.equal(history.subject?.community, "History Neighbourhood");
  assert.ok(history.subject?.fields.some((item) => item.label === "Living area" && item.source === "historical"));
  assert.ok(history.subject?.fields.some((item) => item.label === "Bedrooms" && item.source === "current"));
  assert.equal(history.subject?.history.find((item) => item.mlsNumber === "CMA-DISC-CURRENT")?.cycle, "current");
  assert.equal(history.subject?.history.find((item) => item.mlsNumber === "CMA-DISC-EARLIER")?.cycle, "earlier");
  assert.equal(history.subject?.history.some((item) => item.mlsNumber === "CMA-DISC-NEIGHBOUR"), false);

  const grandFlats = await discoverStudioSubject({ query: "79 Grand Flats Trail, Kitchener" });
  assert.equal(grandFlats.subject?.mlsNumber, null);
  assert.equal(grandFlats.subject?.beds, null);
  assert.equal(grandFlats.subject?.baths, null);
  assert.equal(grandFlats.subject?.sqft, null);
  assert.equal(grandFlats.subject?.yearBuilt, null);
  assert.equal(grandFlats.subject?.propertyType, null);
  assert.equal(grandFlats.subject?.location.quality, "street");
  assert.ok(grandFlats.subject && grandFlats.subject.lat != null && grandFlats.subject.lat > 43.4 && grandFlats.subject.lat < 43.5);
  assert.ok(grandFlats.subject && grandFlats.subject.lng != null && grandFlats.subject.lng < -80.3 && grandFlats.subject.lng > -80.5);
  assert.match(grandFlats.subject?.addressLine ?? "", /79 Grand Flats/i);
  assert.match(grandFlats.subject?.location.note ?? "", /No MLS record matched/);

  const missing = await discoverStudioSubject({ query: "79 Nowhere Discovery Trail, Kitchener" });
  if (missing.subject) {
    assert.equal(missing.subject.mlsNumber, null);
    assert.equal(missing.subject.beds, null);
    assert.equal(missing.subject.sqft, null);
    assert.notEqual(missing.subject.location.quality, "mls");
  } else {
    assert.equal(missing.subject, null);
  }

  console.log("cma-discover-local ok", {
    neverListed: missing.subject ? missing.subject.location.quality : "unresolved",
    grandFlats: grandFlats.subject
      ? { quality: grandFlats.subject.location.quality, note: grandFlats.subject.location.note }
      : null,
  });
}

main()
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.listing.deleteMany({ where: { mlsNumber: { startsWith: "CMA-DISC-" } } });
    await prisma.$disconnect();
  });
