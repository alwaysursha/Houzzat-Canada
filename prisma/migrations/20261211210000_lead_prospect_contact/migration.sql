-- Phone-only CRM prospects. Nullable columns so existing leads are unchanged.
-- Partial unique indexes allow many NULL contacts and keep duplicates
-- inside one workspace. Another tenant's phone does not conflict.

ALTER TABLE "Lead" ADD COLUMN "prospectName" TEXT;
ALTER TABLE "Lead" ADD COLUMN "prospectEmail" TEXT;
ALTER TABLE "Lead" ADD COLUMN "prospectPhone" TEXT;
ALTER TABLE "Lead" ADD COLUMN "prospectPhoneE164" TEXT;
ALTER TABLE "Lead" ADD COLUMN "prospectHomeAddress" TEXT;
ALTER TABLE "Lead" ADD COLUMN "prospectPhoneVerificationOverride" TEXT;
ALTER TABLE "Lead" ADD COLUMN "prospectPhoneVerificationOverrideAt" TIMESTAMP(3);
ALTER TABLE "Lead" ADD COLUMN "prospectPhoneVerificationOverrideValue" TEXT;
ALTER TABLE "Lead" ADD COLUMN "prospectEmailVerificationOverride" TEXT;
ALTER TABLE "Lead" ADD COLUMN "prospectEmailVerificationOverrideAt" TIMESTAMP(3);
ALTER TABLE "Lead" ADD COLUMN "prospectEmailVerificationOverrideValue" TEXT;

CREATE UNIQUE INDEX "Lead_workspace_prospect_phone_key"
  ON "Lead" ("workspaceId", "prospectPhoneE164")
  WHERE "workspaceId" IS NOT NULL AND "prospectPhoneE164" IS NOT NULL;

CREATE UNIQUE INDEX "Lead_workspace_prospect_email_key"
  ON "Lead" ("workspaceId", "prospectEmail")
  WHERE "workspaceId" IS NOT NULL AND "prospectEmail" IS NOT NULL;
