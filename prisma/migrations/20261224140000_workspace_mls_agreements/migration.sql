-- NOT APPLIED. Approval is required before this migration runs.
-- Additive only: new enum and empty agreement table. No UPDATE, DELETE,
-- credential copy, listing backfill, or Houzzat connection change.

CREATE TYPE "WorkspaceMlsAgreementFeedStatus" AS ENUM ('NOT_CONFIRMED', 'PENDING', 'ACTIVE', 'REVOKED');

CREATE TABLE "WorkspaceMlsAgreement" (
    "id" TEXT NOT NULL,
    "workspaceId" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "providerKey" TEXT NOT NULL,
    "agreementIdentifier" TEXT NOT NULL,
    "vowAgreementIdentifier" TEXT,
    "brokerageName" TEXT NOT NULL,
    "idxStatus" "WorkspaceMlsAgreementFeedStatus" NOT NULL DEFAULT 'NOT_CONFIRMED',
    "vowStatus" "WorkspaceMlsAgreementFeedStatus" NOT NULL DEFAULT 'NOT_CONFIRMED',
    "evidenceNote" TEXT,
    "verifiedAt" TIMESTAMP(3),
    "verifiedByOperatorId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "WorkspaceMlsAgreement_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "WorkspaceMlsAgreement_workspaceId_organizationId_providerKey_key" ON "WorkspaceMlsAgreement"("workspaceId", "organizationId", "providerKey");

CREATE INDEX "WorkspaceMlsAgreement_workspaceId_idxStatus_idx" ON "WorkspaceMlsAgreement"("workspaceId", "idxStatus");

CREATE INDEX "WorkspaceMlsAgreement_organizationId_idxStatus_idx" ON "WorkspaceMlsAgreement"("organizationId", "idxStatus");

ALTER TABLE "WorkspaceMlsAgreement" ADD CONSTRAINT "WorkspaceMlsAgreement_workspaceId_fkey" FOREIGN KEY ("workspaceId") REFERENCES "Workspace"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "WorkspaceMlsAgreement" ADD CONSTRAINT "WorkspaceMlsAgreement_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "RealEstateOrganization"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
