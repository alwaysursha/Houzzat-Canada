import assert from "node:assert/strict";
import { selectDiscoveryRows, type DiscoveryRow } from "../src/lib/cma/studio-discover";

function row(partial: Partial<DiscoveryRow> & Pick<DiscoveryRow, "mlsNumber" | "addressLine" | "status">): DiscoveryRow {
  return {
    id: partial.mlsNumber,
    unitNumber: null,
    city: "Kitchener",
    province: "ON",
    postalCode: null,
    community: "Grand River",
    propertyType: "TOWNHOUSE",
    beds: 3,
    baths: 3,
    sqft: null,
    yearBuilt: 2017,
    parkingSpaces: 2,
    lat: 43.45,
    lng: -80.4,
    listPrice: 700000,
    soldPrice: partial.status === "SOLD" ? 690000 : null,
    listedAt: new Date("2026-01-01T00:00:00Z"),
    soldAt: partial.status === "SOLD" ? new Date("2026-03-01T00:00:00Z") : null,
    facts: null,
    ...partial,
  };
}

const active = row({
  mlsNumber: "A1",
  addressLine: "10 King Street",
  status: "ACTIVE",
  unitNumber: "2",
});
const sold = row({
  mlsNumber: "A2",
  addressLine: "10 King Street",
  status: "SOLD",
  unitNumber: "4",
  soldAt: new Date("2026-11-01T00:00:00Z"),
});
const older = row({
  mlsNumber: "A3",
  addressLine: "10 King Street",
  status: "SOLD",
  unitNumber: "2",
  soldAt: new Date("2024-01-01T00:00:00Z"),
});

const ambiguous = selectDiscoveryRows("10 King Street, Kitchener", [active, sold, older]);
assert.equal(ambiguous.ambiguous, true);
assert.equal(ambiguous.subject, null);
assert.equal(ambiguous.candidates.length, 2);

const exact = selectDiscoveryRows("10 King Street unit 2, Kitchener", [active, sold, older]);
assert.equal(exact.ambiguous, false);
assert.equal(exact.subject?.mlsNumber, "A1");
assert.deepEqual(exact.history.map((item) => item.mlsNumber).sort(), ["A1", "A3"]);

const none = selectDiscoveryRows("79 Grand Flats Trail, Kitchener", [active]);
assert.equal(none.subject, null);

console.log("cma-discover-selftest ok");
