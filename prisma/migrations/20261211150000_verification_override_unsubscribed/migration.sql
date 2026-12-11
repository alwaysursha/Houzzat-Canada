-- Additive CRM verification overrides and the Unsubscribed pipeline stage.
ALTER TYPE "LeadStatus" ADD VALUE IF NOT EXISTS 'UNSUBSCRIBED';

ALTER TABLE "User" ADD COLUMN IF NOT EXISTS "phoneVerificationOverride" TEXT;
ALTER TABLE "User" ADD COLUMN IF NOT EXISTS "phoneVerificationOverrideAt" TIMESTAMP(3);
ALTER TABLE "User" ADD COLUMN IF NOT EXISTS "phoneVerificationOverrideByUserId" TEXT;
ALTER TABLE "User" ADD COLUMN IF NOT EXISTS "phoneVerificationOverrideValue" TEXT;
ALTER TABLE "User" ADD COLUMN IF NOT EXISTS "phoneInvalidReason" TEXT;
ALTER TABLE "User" ADD COLUMN IF NOT EXISTS "emailVerificationOverride" TEXT;
ALTER TABLE "User" ADD COLUMN IF NOT EXISTS "emailVerificationOverrideAt" TIMESTAMP(3);
ALTER TABLE "User" ADD COLUMN IF NOT EXISTS "emailVerificationOverrideByUserId" TEXT;
ALTER TABLE "User" ADD COLUMN IF NOT EXISTS "emailVerificationOverrideValue" TEXT;
ALTER TABLE "User" ADD COLUMN IF NOT EXISTS "emailInvalidReason" TEXT;
