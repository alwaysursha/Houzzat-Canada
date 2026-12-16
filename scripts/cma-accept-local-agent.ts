/**
 * Temporary local agent for CMA browser acceptance.
 * Refuses any database other than 127.0.0.1/houzzat_cma_e2e.
 */
import { writeFileSync } from "node:fs";
import bcrypt from "bcryptjs";
import { geocodeAddress } from "../src/lib/geo/geocode";
import { prisma } from "../src/lib/prisma";

const url = new URL(process.env.DATABASE_URL ?? "");
if (url.hostname !== "127.0.0.1" || !url.pathname.endsWith("/houzzat_cma_e2e")) {
  throw new Error("Refusing to run outside the local houzzat_cma_e2e database.");
}

const email = "cma.accept.agent@example.invalid";
const password = `Local-${Date.now().toString(36)}-accept`;

async function main() {
  const located = await geocodeAddress("79 Grand Flats Trail, Kitchener, Ontario, Canada");
  if (!located) throw new Error("Grand Flats location was not resolved.");
  const lat = located.lat;
  const lng = located.lng;

  await prisma.listing.deleteMany({
    where: { mlsNumber: { startsWith: "CMA-ACCEPT-" } },
  });

  const org = await prisma.organization.upsert({
    where: { slug: "cma-accept-local" },
    update: { name: "Local CMA Acceptance" },
    create: { slug: "cma-accept-local", name: "Local CMA Acceptance" },
  });
  const workspace = await prisma.workspace.upsert({
    where: { slug: "houzzat" },
    update: { name: "Local CMA Acceptance", status: "ACTIVE" },
    create: { slug: "houzzat", name: "Local CMA Acceptance", status: "ACTIVE" },
  });
  const passwordHash = await bcrypt.hash(password, 10);
  const existing = await prisma.user.findFirst({ where: { email }, select: { id: true } });
  const user = existing
    ? await prisma.user.update({
        where: { id: existing.id },
        data: {
          name: "Acceptance Agent",
          role: "AGENT",
          workspaceId: workspace.id,
          password: passwordHash,
          emailVerified: new Date(),
        },
      })
    : await prisma.user.create({
        data: {
          email,
          name: "Acceptance Agent",
          role: "AGENT",
          workspaceId: workspace.id,
          password: passwordHash,
          emailVerified: new Date(),
        },
      });
  await prisma.organizationMembership.upsert({
    where: { organizationId_userId: { organizationId: org.id, userId: user.id } },
    update: { role: "OWNER" },
    create: { organizationId: org.id, userId: user.id, role: "OWNER" },
  });
  await prisma.workspaceMember.upsert({
    where: { workspaceId_userId: { workspaceId: workspace.id, userId: user.id } },
    update: { role: "OWNER", status: "ACTIVE", joinedAt: new Date() },
    create: {
      workspaceId: workspace.id,
      userId: user.id,
      role: "OWNER",
      status: "ACTIVE",
      joinedAt: new Date(),
    },
  });

  const stamp = new Date("2026-11-01T00:00:00Z");
  const rows = [
    ["CMA-ACCEPT-ACTIVE", "ACTIVE", "100 Active Court", 3, 3, 1800, 2010, lat + 0.002, lng],
    ["CMA-ACCEPT-SOLD-1", "SOLD", "21 Eden Test Trail", 3, 3, 1650, 2017, lat + 0.001, lng + 0.001],
    ["CMA-ACCEPT-SOLD-2", "SOLD", "44 Zeller Test Crescent", 3, 2, 1500, 2016, lat - 0.001, lng],
    ["CMA-ACCEPT-ACTIVE-COMP", "ACTIVE", "90 Competition Court", 3, 3, null, null, lat + 0.0015, lng - 0.001],
    ["CMA-ACCEPT-COND", "SOLD_CONDITIONAL", "12 Conditional Court", 3, 3, 1700, 2018, lat, lng + 0.002],
    ["CMA-ACCEPT-EXPIRED", "EXPIRED", "300 Expired Court", 3, 2, null, null, lat + 0.02, lng],
  ] as const;
  for (const [mlsNumber, status, addressLine, beds, baths, sqft, yearBuilt, rowLat, rowLng] of rows) {
    await prisma.listing.create({
      data: {
        mlsNumber,
        status,
        dataSource: "mls",
        propertyType: "TOWNHOUSE",
        listPrice: 700000,
        soldPrice: status === "SOLD" ? 680000 : null,
        beds,
        baths,
        sqft,
        yearBuilt,
        addressLine,
        city: "Kitchener",
        community: "Acceptance Neighbourhood",
        lat: rowLat,
        lng: rowLng,
        description: "Synthetic local acceptance listing.",
        brokerageName: "Local CMA Acceptance",
        listedAt: stamp,
        soldAt: status === "SOLD" ? stamp : null,
        updatedAtMls: stamp,
        isMock: true,
      },
    });
  }
  await prisma.listing.create({
    data: {
      mlsNumber: "CMA-ACCEPT-HIST-NOW",
      status: "ACTIVE",
      dataSource: "mls",
      propertyType: "TOWNHOUSE",
      listPrice: 720000,
      beds: 3,
      baths: 3,
      sqft: null,
      yearBuilt: null,
      addressLine: "600 History Court",
      city: "Kitchener",
      lat,
      lng,
      description: "Synthetic current cycle.",
      brokerageName: "Local CMA Acceptance",
      listedAt: stamp,
      updatedAtMls: stamp,
      isMock: true,
    },
  });
  await prisma.listing.create({
    data: {
      mlsNumber: "CMA-ACCEPT-HIST-OLD",
      status: "SOLD",
      dataSource: "mls",
      propertyType: "TOWNHOUSE",
      listPrice: 640000,
      soldPrice: 630000,
      beds: 3,
      baths: 3,
      sqft: 1650,
      yearBuilt: 2017,
      addressLine: "600 History Court",
      city: "Kitchener",
      community: "History Neighbourhood",
      lat,
      lng,
      description: "Synthetic earlier cycle.",
      brokerageName: "Local CMA Acceptance",
      listedAt: new Date("2018-04-01T00:00:00Z"),
      soldAt: new Date("2018-05-01T00:00:00Z"),
      updatedAtMls: new Date("2018-05-01T00:00:00Z"),
      isMock: true,
    },
  });

  writeFileSync(
    "/tmp/cma-accept-login.json",
    JSON.stringify({ email, password, lat, lng, source: located.source }),
  );
  console.log("local acceptance agent ready", { email, source: located.source });
}

main()
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
