-- Advanced lead creation: agent attestation and additive consent provenance.
-- DO NOT apply to production until the implementation has been reviewed.
-- Historical ConsentEvent rows keep null provenance and remain customer-submitted.

CREATE TYPE "ConsentEventProvenance" AS ENUM ('CUSTOMER_SUBMITTED', 'AGENT_RECORDED');
CREATE TYPE "ConsentEventBasis" AS ENUM ('EXPRESS', 'IMPLIED');
CREATE TYPE "ConsentExpressMethod" AS ENUM ('VERBAL', 'WRITTEN', 'ELECTRONIC');
CREATE TYPE "ImpliedConsentRelationship" AS ENUM (
  'EXISTING_BUSINESS',
  'EXISTING_NON_BUSINESS',
  'INQUIRY',
  'BUSINESS_CARD'
);

ALTER TABLE "ConsentEvent" ADD COLUMN "workspaceId" TEXT;
ALTER TABLE "ConsentEvent" ADD COLUMN "recordedByUserId" TEXT;
ALTER TABLE "ConsentEvent" ADD COLUMN "provenance" "ConsentEventProvenance";
ALTER TABLE "ConsentEvent" ADD COLUMN "basis" "ConsentEventBasis";
ALTER TABLE "ConsentEvent" ADD COLUMN "method" "ConsentExpressMethod";
ALTER TABLE "ConsentEvent" ADD COLUMN "obtainedAt" TIMESTAMP(3);
ALTER TABLE "ConsentEvent" ADD COLUMN "scope" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[];
ALTER TABLE "ConsentEvent" ADD COLUMN "authorizedChannels" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[];
ALTER TABLE "ConsentEvent" ADD COLUMN "evidenceRef" TEXT;
ALTER TABLE "ConsentEvent" ADD COLUMN "expressObtainedBy" TEXT;
ALTER TABLE "ConsentEvent" ADD COLUMN "disclosuresConfirmed" BOOLEAN;
ALTER TABLE "ConsentEvent" ADD COLUMN "impliedRelationship" "ImpliedConsentRelationship";
ALTER TABLE "ConsentEvent" ADD COLUMN "effectiveFrom" TIMESTAMP(3);
ALTER TABLE "ConsentEvent" ADD COLUMN "expiresAt" TIMESTAMP(3);

CREATE INDEX "ConsentEvent_workspaceId_userId_idx" ON "ConsentEvent"("workspaceId", "userId");
CREATE INDEX "ConsentEvent_workspaceId_leadId_idx" ON "ConsentEvent"("workspaceId", "leadId");

ALTER TABLE "ConsentEvent"
  ADD CONSTRAINT "ConsentEvent_workspaceId_fkey"
  FOREIGN KEY ("workspaceId") REFERENCES "Workspace"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "ConsentEvent"
  ADD CONSTRAINT "ConsentEvent_recordedByUserId_fkey"
  FOREIGN KEY ("recordedByUserId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

CREATE TABLE "LeadContactAttestation" (
  "id" TEXT NOT NULL,
  "workspaceId" TEXT NOT NULL,
  "leadId" TEXT NOT NULL,
  "recordedByUserId" TEXT NOT NULL,
  "statement" TEXT NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "LeadContactAttestation_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "LeadContactAttestation_workspaceId_leadId_idx"
  ON "LeadContactAttestation"("workspaceId", "leadId");
CREATE INDEX "LeadContactAttestation_workspaceId_createdAt_idx"
  ON "LeadContactAttestation"("workspaceId", "createdAt");

ALTER TABLE "LeadContactAttestation"
  ADD CONSTRAINT "LeadContactAttestation_workspaceId_fkey"
  FOREIGN KEY ("workspaceId") REFERENCES "Workspace"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "LeadContactAttestation"
  ADD CONSTRAINT "LeadContactAttestation_leadId_fkey"
  FOREIGN KEY ("leadId") REFERENCES "Lead"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "LeadContactAttestation"
  ADD CONSTRAINT "LeadContactAttestation_recordedByUserId_fkey"
  FOREIGN KEY ("recordedByUserId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
