-- Additive technical access tables. Does not create technician accounts,
-- enable access, or change tenant memberships.

CREATE TYPE "TechnicalStaffStatus" AS ENUM ('ACTIVE', 'DISABLED');
CREATE TYPE "TechnicalAccessScope" AS ENUM ('SELECTED', 'ALL_CURRENT_AND_FUTURE');
CREATE TYPE "TechnicalSupportSessionStatus" AS ENUM ('ACTIVE', 'ENDED', 'REVOKED', 'EXPIRED');

CREATE TABLE "TechnicalStaff" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "status" "TechnicalStaffStatus" NOT NULL DEFAULT 'ACTIVE',
    "accessScope" "TechnicalAccessScope" NOT NULL DEFAULT 'SELECTED',
    "mfaSecretEnc" TEXT,
    "mfaEnabledAt" TIMESTAMP(3),
    "createdByOperatorId" TEXT,
    "disabledAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "TechnicalStaff_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "TechnicalStaffWorkspace" (
    "staffId" TEXT NOT NULL,
    "workspaceId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "TechnicalStaffWorkspace_pkey" PRIMARY KEY ("staffId","workspaceId")
);

CREATE TABLE "TechnicalAccessGlobalControl" (
    "id" TEXT NOT NULL DEFAULT 'global',
    "disabled" BOOLEAN NOT NULL DEFAULT true,
    "disabledAt" TIMESTAMP(3),
    "disabledByOperatorId" TEXT,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "TechnicalAccessGlobalControl_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "TechnicalWorkspaceAccess" (
    "workspaceId" TEXT NOT NULL,
    "disabled" BOOLEAN NOT NULL DEFAULT false,
    "disabledAt" TIMESTAMP(3),
    "testConsumerUserId" TEXT,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "TechnicalWorkspaceAccess_pkey" PRIMARY KEY ("workspaceId")
);

CREATE TABLE "TechnicalSupportSession" (
    "id" TEXT NOT NULL,
    "staffId" TEXT NOT NULL,
    "workspaceId" TEXT NOT NULL,
    "hostname" TEXT NOT NULL,
    "reason" TEXT NOT NULL,
    "status" "TechnicalSupportSessionStatus" NOT NULL DEFAULT 'ACTIVE',
    "startedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "endedAt" TIMESTAMP(3),
    "revokedAt" TIMESTAMP(3),
    "lastSeenAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "TechnicalSupportSession_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "TechnicalSupportHandoff" (
    "id" TEXT NOT NULL,
    "sessionId" TEXT NOT NULL,
    "tokenHash" TEXT NOT NULL,
    "hostname" TEXT NOT NULL,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "consumedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "TechnicalSupportHandoff_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "TechnicalPermissionGrant" (
    "id" TEXT NOT NULL,
    "staffId" TEXT NOT NULL,
    "workspaceId" TEXT NOT NULL,
    "action" TEXT NOT NULL,
    "reason" TEXT NOT NULL,
    "grantedByOperatorId" TEXT NOT NULL,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "revokedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "TechnicalPermissionGrant_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "TechnicalAuditEvent" (
    "id" TEXT NOT NULL,
    "staffId" TEXT,
    "sessionId" TEXT,
    "workspaceId" TEXT,
    "hostname" TEXT,
    "action" TEXT NOT NULL,
    "summary" TEXT NOT NULL,
    "metadata" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "TechnicalAuditEvent_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "TechnicalStaff_userId_key" ON "TechnicalStaff"("userId");
CREATE INDEX "TechnicalStaff_status_idx" ON "TechnicalStaff"("status");
CREATE UNIQUE INDEX "TechnicalSupportHandoff_tokenHash_key" ON "TechnicalSupportHandoff"("tokenHash");
CREATE INDEX "TechnicalSupportSession_staffId_status_idx" ON "TechnicalSupportSession"("staffId", "status");
CREATE INDEX "TechnicalSupportSession_workspaceId_status_idx" ON "TechnicalSupportSession"("workspaceId", "status");
CREATE INDEX "TechnicalSupportSession_expiresAt_idx" ON "TechnicalSupportSession"("expiresAt");
CREATE INDEX "TechnicalSupportHandoff_sessionId_idx" ON "TechnicalSupportHandoff"("sessionId");
CREATE INDEX "TechnicalPermissionGrant_staffId_workspaceId_expiresAt_idx" ON "TechnicalPermissionGrant"("staffId", "workspaceId", "expiresAt");
CREATE INDEX "TechnicalAuditEvent_createdAt_idx" ON "TechnicalAuditEvent"("createdAt");
CREATE INDEX "TechnicalAuditEvent_staffId_createdAt_idx" ON "TechnicalAuditEvent"("staffId", "createdAt");
CREATE INDEX "TechnicalAuditEvent_workspaceId_createdAt_idx" ON "TechnicalAuditEvent"("workspaceId", "createdAt");

ALTER TABLE "TechnicalStaff" ADD CONSTRAINT "TechnicalStaff_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "TechnicalStaffWorkspace" ADD CONSTRAINT "TechnicalStaffWorkspace_staffId_fkey" FOREIGN KEY ("staffId") REFERENCES "TechnicalStaff"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "TechnicalStaffWorkspace" ADD CONSTRAINT "TechnicalStaffWorkspace_workspaceId_fkey" FOREIGN KEY ("workspaceId") REFERENCES "Workspace"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "TechnicalWorkspaceAccess" ADD CONSTRAINT "TechnicalWorkspaceAccess_workspaceId_fkey" FOREIGN KEY ("workspaceId") REFERENCES "Workspace"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "TechnicalSupportSession" ADD CONSTRAINT "TechnicalSupportSession_staffId_fkey" FOREIGN KEY ("staffId") REFERENCES "TechnicalStaff"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "TechnicalSupportSession" ADD CONSTRAINT "TechnicalSupportSession_workspaceId_fkey" FOREIGN KEY ("workspaceId") REFERENCES "Workspace"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "TechnicalSupportHandoff" ADD CONSTRAINT "TechnicalSupportHandoff_sessionId_fkey" FOREIGN KEY ("sessionId") REFERENCES "TechnicalSupportSession"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "TechnicalPermissionGrant" ADD CONSTRAINT "TechnicalPermissionGrant_staffId_fkey" FOREIGN KEY ("staffId") REFERENCES "TechnicalStaff"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "TechnicalPermissionGrant" ADD CONSTRAINT "TechnicalPermissionGrant_workspaceId_fkey" FOREIGN KEY ("workspaceId") REFERENCES "Workspace"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "TechnicalAuditEvent" ADD CONSTRAINT "TechnicalAuditEvent_staffId_fkey" FOREIGN KEY ("staffId") REFERENCES "TechnicalStaff"("id") ON DELETE SET NULL ON UPDATE CASCADE;

INSERT INTO "TechnicalAccessGlobalControl" ("id", "disabled", "disabledAt", "updatedAt")
VALUES ('global', true, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP);
