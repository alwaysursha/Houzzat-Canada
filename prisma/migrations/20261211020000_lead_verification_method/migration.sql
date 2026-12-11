-- Additive verification evidence. Nullable so existing clients and rows stay valid.
ALTER TABLE "User" ADD COLUMN IF NOT EXISTS "emailSystemVerifiedAt" TIMESTAMP(3);
ALTER TABLE "User" ADD COLUMN IF NOT EXISTS "emailVerificationMethod" TEXT;
ALTER TABLE "User" ADD COLUMN IF NOT EXISTS "emailVerifiedByUserId" TEXT;
ALTER TABLE "User" ADD COLUMN IF NOT EXISTS "phoneVerifiedByUserId" TEXT;
