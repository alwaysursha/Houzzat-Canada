/**
 * Re-runs the saved local Grand Flats search with expansion on.
 * Refuses any database other than local houzzat_cma_e2e.
 */
import { writeFileSync } from "node:fs";
import type { Prisma } from "@prisma/client";
import { findAdvancedCompsFromSubject } from "../src/lib/cma/engine";
import { renderSavedCmaPrintHtml } from "../src/lib/cma/pdf";
import { CMA_JSON_VERSION, parseSubjectSnapshot } from "../src/lib/cma/schema";
import { prisma } from "../src/lib/prisma";

const REPORT_ID = "cmxpm4p3a000c6fw49qwjuf0g";

async function main() {
  const url = new URL(process.env.DATABASE_URL ?? "");
  if (url.hostname !== "127.0.0.1" || !url.pathname.endsWith("/houzzat_cma_e2e")) {
    throw new Error("Refusing to run outside the local houzzat_cma_e2e database.");
  }

  const report = await prisma.cmaReport.findUnique({ where: { id: REPORT_ID } });
  if (!report?.workspaceId) {
    throw new Error("Local acceptance report was not found.");
  }
  const subject = parseSubjectSnapshot(report.subjectSnapshot);
  if (!subject) throw new Error("Subject snapshot missing.");

  const found = await findAdvancedCompsFromSubject({
    subject,
    criteria: {
      radiusKm: 1.5,
      soldAgeDays: 90,
      expand: true,
      soldLimit: 10,
      competitionLimit: 6,
    },
    excludeMls: report.subjectMls ? [report.subjectMls] : [],
  });
  if ("error" in found) throw new Error(found.error);

  const sold = found.selectedComps.filter((comp) => comp.role === "SOLD");
  console.log(
    JSON.stringify(
      {
        requestedSold: 10,
        expand: true,
        soldReturned: sold.length,
        widenStage: found.analysis.widenStage,
        candidateCount: found.candidateCount,
        indicatedLow: found.analysis.weightedIndicatedLow,
        indicatedHigh: found.analysis.weightedIndicatedHigh,
        propertyTypes: [
          ...new Set(found.selectedComps.map((comp) => comp.property.propertyType)),
        ],
        sold: sold.map((comp) => ({
          address: comp.property.addressLine,
          type: comp.property.propertyType,
          soldPrice: comp.property.soldPrice,
          beds: comp.property.beds,
          baths: comp.property.baths,
          sqft: comp.property.sqft,
          gaps: comp.negativeReasons,
        })),
        competition: found.selectedComps
          .filter((comp) => comp.role !== "SOLD")
          .map((comp) => ({
            address: comp.property.addressLine,
            role: comp.role,
            type: comp.property.propertyType,
          })),
        expansionNote: found.expansionNote,
      },
      null,
      2,
    ),
  );

  await prisma.cmaReport.update({
    where: { id: report.id },
    data: {
      summary: `${found.summary} ${found.expansionNote}`,
      selectedComps: {
        version: CMA_JSON_VERSION,
        items: found.selectedComps,
      } as unknown as Prisma.InputJsonValue,
      analysis: found.analysis as unknown as Prisma.InputJsonValue,
      comps: found.selectedComps.map((comp) => ({
        mlsNumber: comp.mlsNumber,
        addressLine: comp.property.addressLine,
        status: comp.property.status,
        listPrice: comp.property.listPrice,
        soldPrice: comp.property.soldPrice,
        beds: comp.property.beds,
        baths: comp.property.baths,
        sqft: comp.property.sqft,
        distanceKm: comp.distanceKm,
      })) as Prisma.InputJsonValue,
    },
  });

  const html = await renderSavedCmaPrintHtml({
    reportId: report.id,
    workspaceId: report.workspaceId,
  });
  if (!html.ok) throw new Error(html.message);
  writeFileSync("/tmp/cma-accept-print.html", html.html);
  console.log(
    JSON.stringify({
      htmlBytes: html.html.length,
      aboveRange: html.html.includes("is above the indicated range"),
      labelsUnknownBed: html.html.includes("Bed count unknown"),
      labelsSubjectBed: html.html.includes("Subject bed count was not recorded"),
      notWidened: html.html.includes("Search criteria were not widened"),
      recommendedLabel: html.html.includes("$725,000"),
    }),
  );
}

main()
  .catch((error: unknown) => {
    console.error(error instanceof Error ? error.message : "expansion check failed");
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
