-- NOT APPLIED. Approval is required before this migration runs.
-- Additive only: new enum, new empty table, one nullable JSONB column,
-- and a new empty secret table. No UPDATE, DELETE, listing backfill,
-- or index build on Listing. providerPolicy has no default, so PostgreSQL
-- does not rewrite WorkspaceDataConnection. Existing credentialRef values
-- stay as they are. The column add takes a brief catalog lock.

CREATE TYPE "WorkspaceListingInventoryMode" AS ENUM ('NONE', 'DEMO', 'LIVE_MLS');

CREATE TABLE "WorkspaceListingInventorySetting" (
    "workspaceId" TEXT NOT NULL,
    "mode" "WorkspaceListingInventoryMode" NOT NULL DEFAULT 'NONE',
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "updatedByOperatorId" TEXT,

    CONSTRAINT "WorkspaceListingInventorySetting_pkey" PRIMARY KEY ("workspaceId")
);

ALTER TABLE "WorkspaceListingInventorySetting"
ADD CONSTRAINT "WorkspaceListingInventorySetting_workspaceId_fkey"
FOREIGN KEY ("workspaceId") REFERENCES "Workspace"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "WorkspaceDataConnection" ADD COLUMN "providerPolicy" JSONB;

CREATE TABLE "WorkspaceDataConnectionSecret" (
    "connectionId" TEXT NOT NULL,
    "ciphertext" TEXT NOT NULL,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "WorkspaceDataConnectionSecret_pkey" PRIMARY KEY ("connectionId")
);

ALTER TABLE "WorkspaceDataConnectionSecret"
ADD CONSTRAINT "WorkspaceDataConnectionSecret_connectionId_fkey"
FOREIGN KEY ("connectionId") REFERENCES "WorkspaceDataConnection"("id") ON DELETE CASCADE ON UPDATE CASCADE;
