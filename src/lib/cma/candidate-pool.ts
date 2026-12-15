/**
 * Comparable retrieval policy shared by the CMA engine and its regression test.
 *
 * PostgreSQL `ORDER BY soldAt DESC` is NULLS FIRST. A single 200-row window
 * therefore fills with active listings and drops sold evidence. Sold and
 * competition rows are selected separately, and each sold pass applies its
 * own geographic box and sold-date floor before the row limit.
 */

export type CandidateStatus =
  | "ACTIVE"
  | "SOLD_CONDITIONAL"
  | "SOLD"
  | "LEASED"
  | "SUSPENDED"
  | "EXPIRED"
  | "TERMINATED";

export type SaleCandidate = {
  mlsNumber: string;
  status: CandidateStatus;
  transactionType: "SALE" | "LEASE";
  dataSource: string;
  soldPrice: number | null;
  soldAt: Date | null;
  updatedAtMls: Date;
  lat: number;
  lng: number;
  beds: number;
  addressLine: string;
  unitNumber: string | null;
  propertyType: string;
};

export type GeoBox = {
  south: number;
  north: number;
  west: number;
  east: number;
};

export function bboxFromRadiusKm(lat: number, lng: number, km: number): GeoBox {
  const latDelta = km / 111.32;
  const lngDelta = km / (111.32 * Math.cos((lat * Math.PI) / 180) || 1);
  return {
    south: lat - latDelta,
    north: lat + latDelta,
    west: lng - lngDelta,
    east: lng + lngDelta,
  };
}

export function soldWindow(input: {
  now: Date;
  maxSoldAgeDays: number;
  lat: number;
  lng: number;
  maxKm: number;
}): { soldSince: Date; box: GeoBox } {
  return {
    soldSince: new Date(
      input.now.getTime() - input.maxSoldAgeDays * 24 * 60 * 60 * 1000,
    ),
    box: bboxFromRadiusKm(input.lat, input.lng, input.maxKm),
  };
}

export function withinBox(lat: number, lng: number, box: GeoBox): boolean {
  return (
    lat >= box.south &&
    lat <= box.north &&
    lng >= box.west &&
    lng <= box.east
  );
}

export type CandidateSelectionInput = {
  subjectMls: string;
  excludeMls: string[];
  propertyTypes: string[];
  subjectBeds: number | null;
  box: GeoBox;
  soldSince: Date;
  soldLimit: number;
  competitionLimit: number;
};

function bedsMatch(subjectBeds: number | null, beds: number): boolean {
  if (subjectBeds == null) return true;
  return beds >= Math.max(subjectBeds - 1.5, 0) && beds <= subjectBeds + 1.5;
}

function saleInventoryMatch(
  row: SaleCandidate,
  input: CandidateSelectionInput,
): boolean {
  const syntheticStaging =
    row.dataSource === "synthetic" &&
    process.env.STAGING_DATABASE_BRANCH_ID === "br-divine-base-axlbztal";
  if (row.dataSource !== "mls" && !syntheticStaging) return false;
  if (row.transactionType !== "SALE") return false;
  if (!input.propertyTypes.includes(row.propertyType)) return false;
  if (row.mlsNumber === input.subjectMls) return false;
  if (input.excludeMls.includes(row.mlsNumber)) return false;
  if (!withinBox(row.lat, row.lng, input.box)) return false;
  if (!bedsMatch(input.subjectBeds, row.beds)) return false;
  return true;
}

export function selectSoldCandidates(
  rows: SaleCandidate[],
  input: CandidateSelectionInput,
): SaleCandidate[] {
  return rows
    .filter((row) => {
      if (!saleInventoryMatch(row, input)) return false;
      if (row.status !== "SOLD") return false;
      if (row.soldPrice == null || row.soldPrice <= 0) return false;
      if (row.soldAt == null || row.soldAt.getTime() < input.soldSince.getTime()) {
        return false;
      }
      return true;
    })
    .sort((a, b) => b.soldAt!.getTime() - a.soldAt!.getTime())
    .slice(0, input.soldLimit);
}

export function selectCompetitionCandidates(
  rows: SaleCandidate[],
  input: CandidateSelectionInput,
): SaleCandidate[] {
  return rows
    .filter((row) => {
      if (!saleInventoryMatch(row, input)) return false;
      return row.status === "ACTIVE" || row.status === "SOLD_CONDITIONAL";
    })
    .sort((a, b) => b.updatedAtMls.getTime() - a.updatedAtMls.getTime())
    .slice(0, input.competitionLimit);
}

/** PostgreSQL `ORDER BY soldAt DESC` default: nulls sort before dated rows. */
export function nullsFirstSoldAtTake<T>(
  rows: T[],
  take: number,
  soldAt: (row: T) => Date | null,
): T[] {
  return [...rows]
    .sort((a, b) => {
      const aSold = soldAt(a);
      const bSold = soldAt(b);
      if (aSold == null && bSold == null) return 0;
      if (aSold == null) return -1;
      if (bSold == null) return 1;
      return bSold.getTime() - aSold.getTime();
    })
    .slice(0, take);
}

export function dedupeCivicHistory<T extends {
  status: string;
  addressLine: string;
  unitNumber: string | null;
  soldAt: Date | null;
}>(rows: T[]): T[] {
  const best = new Map<string, T>();
  for (const row of rows) {
    if (row.status !== "SOLD") continue;
    const key = civicKey(row.addressLine, row.unitNumber);
    const prev = best.get(key);
    if (!prev) {
      best.set(key, row);
      continue;
    }
    const prevMs = prev.soldAt?.getTime() ?? 0;
    const nextMs = row.soldAt?.getTime() ?? 0;
    if (nextMs >= prevMs) best.set(key, row);
  }
  const soldKeys = new Set(best.keys());
  const out: T[] = [...best.values()];
  for (const row of rows) {
    if (row.status === "SOLD") continue;
    if (soldKeys.has(civicKey(row.addressLine, row.unitNumber))) continue;
    out.push(row);
  }
  return out;
}

function civicKey(addressLine: string, unitNumber: string | null): string {
  return `${addressLine.trim().toLowerCase()}|${(unitNumber ?? "").trim().toLowerCase()}`;
}
