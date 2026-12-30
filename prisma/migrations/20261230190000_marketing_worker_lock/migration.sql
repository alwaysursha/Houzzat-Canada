-- Additive marketing worker lock and last-run stamp.
-- Does not enroll leads, activate campaigns, or change tenant records.

ALTER TABLE "MarketingGlobalControl"
  ADD COLUMN IF NOT EXISTS "workerLockUntil" TIMESTAMP(3),
  ADD COLUMN IF NOT EXISTS "workerLockOwner" TEXT,
  ADD COLUMN IF NOT EXISTS "lastWorkerAt" TIMESTAMP(3),
  ADD COLUMN IF NOT EXISTS "lastWorkerOwner" TEXT;
