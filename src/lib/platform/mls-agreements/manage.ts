/**
 * Master Admin membership verification and tenant agreement records.
 * Evidence only. Vendor bearer tokens are never stored here.
 */
import type { PrismaClient } from "@prisma/client";
import { mlsProviderDefinition } from "@/lib/listings/mls-providers/catalog";
import { writePlatformAuditEvent } from "@/lib/platform/audit";
import { DataConnectionActionError } from "@/lib/platform/listing-inventory/errors";
import {
  parseMlsAgreementFeedStatus,
  type WorkspaceMlsAgreementFeedStatus,
} from "@/lib/tenancy/mls-agreement/contract";

function requiredText(value: unknown, label: string): string {
  if (typeof value !== "string" || value.trim().length === 0) {
    throw new DataConnectionActionError(`${label} is required.`, 400, "INVALID_BODY");
  }
  return value.trim();
}

async function assertWorkspace(db: PrismaClient, workspaceId: string) {
  const workspace = await db.workspace.findUnique({
    where: { id: workspaceId },
    select: { id: true, slug: true },
  });
  if (!workspace) {
    throw new DataConnectionActionError("Workspace was not found.", 404, "WORKSPACE_NOT_FOUND");
  }
  return workspace;
}

export async function verifyWorkspaceMembership(input: {
  db: PrismaClient;
  operatorId: string;
  workspaceId: string;
  organizationId: string;
  membershipIdentifier: unknown;
  evidenceNote?: unknown;
}) {
  const workspace = await assertWorkspace(input.db, input.workspaceId);
  if (workspace.slug === "houzzat") {
    throw new DataConnectionActionError(
      "Houzzat.com keeps its existing MLS integration. Membership was left unchanged.",
      409,
      "HOUZZAT_INTEGRATION_PROTECTED",
    );
  }
  const membershipIdentifier = requiredText(input.membershipIdentifier, "Board member ID");
  const organization = await input.db.realEstateOrganization.findUnique({
    where: { id: input.organizationId },
    select: { id: true },
  });
  if (!organization) {
    throw new DataConnectionActionError("That real estate board was not found.", 404, "ORGANIZATION_NOT_FOUND");
  }
  const evidenceNote = typeof input.evidenceNote === "string" && input.evidenceNote.trim()
    ? input.evidenceNote.trim()
    : null;
  const membership = await input.db.workspaceRealEstateOrganizationMembership.upsert({
    where: {
      workspaceId_organizationId: {
        workspaceId: input.workspaceId,
        organizationId: input.organizationId,
      },
    },
    create: {
      workspaceId: input.workspaceId,
      organizationId: input.organizationId,
      membershipIdentifier,
      status: "VERIFIED",
    },
    update: {
      membershipIdentifier,
      status: "VERIFIED",
    },
    select: {
      id: true,
      membershipIdentifier: true,
      status: true,
    },
  });
  await writePlatformAuditEvent(
    {
      actorOperatorId: input.operatorId,
      actorType: "OPERATOR",
      action: "reo_membership.verified",
      entityType: "WorkspaceRealEstateOrganizationMembership",
      entityId: membership.id,
      summary: "Board membership verified for this workspace.",
      metadata: {
        workspaceId: input.workspaceId,
        organizationId: input.organizationId,
        membershipIdentifier,
        evidenceNote,
      },
    },
    input.db,
  );
  return membership;
}

export async function saveWorkspaceMlsAgreement(input: {
  db: PrismaClient;
  operatorId: string;
  workspaceId: string;
  organizationId: string;
  providerKey: string;
  agreementIdentifier: unknown;
  vowAgreementIdentifier?: unknown;
  brokerageName: unknown;
  idxStatus: unknown;
  vowStatus: unknown;
  evidenceNote?: unknown;
}) {
  const workspace = await assertWorkspace(input.db, input.workspaceId);
  if (workspace.slug === "houzzat") {
    throw new DataConnectionActionError(
      "Houzzat.com keeps its existing MLS integration. Agreement records are not rewritten here.",
      409,
      "HOUZZAT_INTEGRATION_PROTECTED",
    );
  }
  const provider = mlsProviderDefinition(input.providerKey);
  if (!provider) {
    throw new DataConnectionActionError("That MLS provider is not in the catalog.", 400, "UNKNOWN_PROVIDER");
  }
  const organization = await input.db.realEstateOrganization.findUnique({
    where: { id: input.organizationId },
    select: { id: true },
  });
  if (!organization) {
    throw new DataConnectionActionError("That real estate board was not found.", 404, "ORGANIZATION_NOT_FOUND");
  }
  const agreementIdentifier = requiredText(input.agreementIdentifier, "Agreement ID");
  const vowAgreementIdentifier = typeof input.vowAgreementIdentifier === "string" && input.vowAgreementIdentifier.trim()
    ? input.vowAgreementIdentifier.trim()
    : null;
  const brokerageName = requiredText(input.brokerageName, "Brokerage");
  const idxStatus = parseMlsAgreementFeedStatus(input.idxStatus);
  const vowStatus = parseMlsAgreementFeedStatus(input.vowStatus) ?? "NOT_CONFIRMED";
  if (!idxStatus) {
    throw new DataConnectionActionError("Choose an IDX agreement status.", 400, "INVALID_IDX_STATUS");
  }
  if (vowStatus === "ACTIVE" && idxStatus !== "ACTIVE") {
    throw new DataConnectionActionError(
      "VOW can be marked active only after IDX is independently active.",
      409,
      "VOW_REQUIRES_IDX",
    );
  }
  const evidenceNote = typeof input.evidenceNote === "string" && input.evidenceNote.trim()
    ? input.evidenceNote.trim()
    : null;
  const now = new Date();
  const agreement = await input.db.workspaceMlsAgreement.upsert({
    where: {
      workspaceId_organizationId_providerKey: {
        workspaceId: input.workspaceId,
        organizationId: input.organizationId,
        providerKey: input.providerKey,
      },
    },
    create: {
      workspaceId: input.workspaceId,
      organizationId: input.organizationId,
      providerKey: input.providerKey,
      agreementIdentifier,
      vowAgreementIdentifier,
      brokerageName,
      idxStatus,
      vowStatus,
      evidenceNote,
      verifiedAt: idxStatus === "ACTIVE" ? now : null,
      verifiedByOperatorId: idxStatus === "ACTIVE" ? input.operatorId : null,
    },
    update: {
      agreementIdentifier,
      vowAgreementIdentifier,
      brokerageName,
      idxStatus,
      vowStatus,
      evidenceNote,
      verifiedAt: idxStatus === "ACTIVE" ? now : null,
      verifiedByOperatorId: idxStatus === "ACTIVE" ? input.operatorId : null,
    },
  });
  const connection = await input.db.workspaceDataConnection.findUnique({
    where: {
      workspaceId_organizationId_providerKey: {
        workspaceId: input.workspaceId,
        organizationId: input.organizationId,
        providerKey: input.providerKey,
      },
    },
    select: { id: true },
  });
  if (connection) {
    await input.db.workspaceDataConnection.update({
      where: { id: connection.id },
      data: {
        providerPolicy: {
          idxAuthorized: idxStatus === "ACTIVE",
          vowAuthorized: vowStatus === "ACTIVE",
        },
      },
    });
  }
  await writePlatformAuditEvent(
    {
      actorOperatorId: input.operatorId,
      actorType: "OPERATOR",
      action: "mls_agreement.saved",
      entityType: "WorkspaceMlsAgreement",
      entityId: agreement.id,
      summary: "Tenant MLS agreement evidence saved for this workspace.",
      metadata: {
        workspaceId: input.workspaceId,
        organizationId: input.organizationId,
        providerKey: input.providerKey,
        agreementIdentifier,
        vowAgreementIdentifier,
        brokerageName,
        idxStatus,
        vowStatus,
      },
    },
    input.db,
  );
  return {
    id: agreement.id,
    agreementIdentifier: agreement.agreementIdentifier,
    vowAgreementIdentifier: agreement.vowAgreementIdentifier,
    brokerageName: agreement.brokerageName,
    idxStatus: agreement.idxStatus as WorkspaceMlsAgreementFeedStatus,
    vowStatus: agreement.vowStatus as WorkspaceMlsAgreementFeedStatus,
    evidenceNote: agreement.evidenceNote,
    verifiedAt: agreement.verifiedAt?.toISOString() ?? null,
  };
}
