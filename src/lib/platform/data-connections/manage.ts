/**
 * Master Admin MLS connection management.
 * Vendor tokens stay in platform storage. Workspace secrets stay encrypted per workspace.
 * Houzzat platform tokens are never copied into another workspace.
 * ACTIVE status still does not grant inventory until membership is verified and capabilities exist;
 * the entitlement resolver enforces that separately.
 */
import type { Prisma, PrismaClient, WorkspaceDataConnectionCapabilityKind } from "@prisma/client";
import { writePlatformAuditEvent } from "@/lib/platform/audit";
import { DataConnectionActionError } from "@/lib/platform/listing-inventory/errors";
import {
  connectionAuditMetadata,
  evaluateLiveConnectionActivation,
  listingDataAuthorized,
  platformCredentialReplacementAllowed,
  providerAuthenticationSucceeded,
} from "@/lib/platform/data-connections/activation";
import { testPropTxConnection } from "@/lib/listings/mls-providers/proptx-test";
import {
  MLS_PROVIDER_CATALOG,
  isImplementedMlsProvider,
  mlsProviderDefinition,
} from "@/lib/listings/mls-providers/catalog";
import { getPropTxIdxConfig } from "@/lib/proptx/config";
import {
  decryptConnectionCredentials,
  encryptConnectionCredentials,
  requireConnectionEncryptionKey,
  workspaceSecretRef,
  type WorkspaceConnectionCredentials,
} from "@/lib/tenancy/data-connection/secrets";
import {
  HOUZZAT_WORKSPACE_SLUG,
  isPlatformVendorCredentialRef,
  parseMlsCredentialMode,
  platformVendorCredentialRef,
  vendorAgreementRequired,
  vendorCredentialsConfigured,
  idxAgreementAllowsAccess,
  type MlsCredentialMode,
} from "@/lib/tenancy/vendor-credentials";

const CAPABILITIES: readonly WorkspaceDataConnectionCapabilityKind[] = [
  "ACTIVE_LISTINGS",
  "SOLD",
  "HISTORY",
  "OPEN_HOUSES",
  "MEDIA",
];

export type ConnectionAdminView = {
  id: string;
  organizationId: string;
  organizationSlug: string;
  organizationName: string;
  providerKey: string;
  providerImplemented: boolean;
  status: string;
  credentialPresent: boolean;
  credentialMode: MlsCredentialMode | null;
  capabilities: WorkspaceDataConnectionCapabilityKind[];
  idxAuthorized: boolean;
  vowAuthorized: boolean;
  lastVerifiedAt: string | null;
  providerAuthenticated: boolean;
  listingDataAuthorized: boolean;
  lastSuccessfulAccessAt: string | null;
  lastErrorCode: string | null;
  membershipStatus: string | null;
  membershipIdentifier: string | null;
  agreementIdentifier: string | null;
  vowAgreementIdentifier: string | null;
  brokerageName: string | null;
  idxAgreementStatus: string | null;
  vowAgreementStatus: string | null;
};

type Policy = { idxAuthorized?: boolean; vowAuthorized?: boolean };

function policyOf(value: Prisma.JsonValue | null): Policy {
  if (!value || typeof value !== "object" || Array.isArray(value)) return {};
  const record = value as Policy;
  return {
    idxAuthorized: record.idxAuthorized === true,
    vowAuthorized: record.vowAuthorized === true,
  };
}

function credentialsFromBody(body: WorkspaceConnectionCredentials | undefined): WorkspaceConnectionCredentials {
  if (!body) return {};
  return {
    endpointUrl: body.endpointUrl,
    tokenId: body.tokenId,
    bearerToken: body.bearerToken,
    apiKey: body.apiKey,
    oauthClientId: body.oauthClientId,
    oauthClientSecret: body.oauthClientSecret,
  };
}

function parseCapabilities(value: unknown): WorkspaceDataConnectionCapabilityKind[] {
  if (!Array.isArray(value)) return [];
  const selected = new Set<WorkspaceDataConnectionCapabilityKind>();
  for (const item of value) {
    if (typeof item === "string" && CAPABILITIES.includes(item as WorkspaceDataConnectionCapabilityKind)) {
      selected.add(item as WorkspaceDataConnectionCapabilityKind);
    }
  }
  return [...selected];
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

function credentialModeOf(credentialRef: string | null | undefined): MlsCredentialMode | null {
  if (isPlatformVendorCredentialRef(credentialRef)) return "vendor";
  if (credentialRef?.startsWith("workspace-secret:")) return "workspace";
  return credentialRef ? "workspace" : null;
}

function credentialPresentFor(input: {
  credentialRef: string | null | undefined;
  hasSecret: boolean;
  providerKey: string;
}): boolean {
  if (isPlatformVendorCredentialRef(input.credentialRef)) {
    return vendorCredentialsConfigured(input.providerKey);
  }
  return Boolean(input.credentialRef && input.hasSecret);
}

export async function listMlsConnectionAdmin(db: PrismaClient, workspaceId: string) {
  const workspace = await assertWorkspace(db, workspaceId);
  const [organizations, connections, memberships, agreements] = await Promise.all([
    db.realEstateOrganization.findMany({
      where: { active: true },
      select: { id: true, slug: true, name: true, supportStatus: true },
      orderBy: { name: "asc" },
    }),
    db.workspaceDataConnection.findMany({
      where: { workspaceId },
      select: {
        id: true,
        organizationId: true,
        providerKey: true,
        status: true,
        credentialRef: true,
        lastVerifiedAt: true,
        lastSuccessfulAccessAt: true,
        lastErrorCode: true,
        providerPolicy: true,
        capabilities: { select: { capability: true } },
        secret: { select: { connectionId: true } },
        organization: { select: { slug: true, name: true } },
      },
    }),
    db.workspaceRealEstateOrganizationMembership.findMany({
      where: { workspaceId },
      select: { organizationId: true, status: true, membershipIdentifier: true },
    }),
    db.workspaceMlsAgreement.findMany({
      where: { workspaceId },
      select: {
        organizationId: true,
        providerKey: true,
        agreementIdentifier: true,
        vowAgreementIdentifier: true,
        brokerageName: true,
        idxStatus: true,
        vowStatus: true,
      },
    }),
  ]);
  const membershipByOrg = new Map(memberships.map((row) => [row.organizationId, row]));
  const agreementByKey = new Map(
    agreements.map((row) => [`${row.organizationId}:${row.providerKey}`, row]),
  );
  return {
    workspaceSlug: workspace.slug,
    vendorCredentialsConfigured: vendorCredentialsConfigured("proptx"),
    providers: MLS_PROVIDER_CATALOG.map((provider) => ({
      key: provider.key,
      label: provider.label,
      implemented: provider.implemented,
      summary: provider.summary,
      credentialFields: provider.credentialFields,
      supportsIdxVow: provider.supportsIdxVow,
    })),
    organizations,
    memberships: memberships.map((row) => ({
      organizationId: row.organizationId,
      status: row.status,
      membershipIdentifier: row.membershipIdentifier,
    })),
    agreements: agreements.map((row) => ({
      organizationId: row.organizationId,
      providerKey: row.providerKey,
      agreementIdentifier: row.agreementIdentifier,
      vowAgreementIdentifier: row.vowAgreementIdentifier,
      brokerageName: row.brokerageName,
      idxStatus: row.idxStatus,
      vowStatus: row.vowStatus,
    })),
    connections: connections.map((connection): ConnectionAdminView => {
      const policy = policyOf(connection.providerPolicy);
      const providerImplemented = isImplementedMlsProvider(connection.providerKey);
      const capabilities = connection.capabilities.map((row) => row.capability);
      const membership = membershipByOrg.get(connection.organizationId);
      const membershipStatus = membership?.status ?? null;
      const agreement = agreementByKey.get(`${connection.organizationId}:${connection.providerKey}`);
      const providerAuthenticated = providerAuthenticationSucceeded({
        authenticatedAt: connection.lastVerifiedAt,
        errorCode: connection.lastErrorCode,
      });
      const credentialPresent = credentialPresentFor({
        credentialRef: connection.credentialRef,
        hasSecret: Boolean(connection.secret),
        providerKey: connection.providerKey,
      });
      const idxAgreementActive = vendorAgreementRequired({
        workspaceSlug: workspace.slug,
        credentialRef: connection.credentialRef,
      })
        ? idxAgreementAllowsAccess(agreement?.idxStatus)
        : undefined;
      return {
        id: connection.id,
        organizationId: connection.organizationId,
        organizationSlug: connection.organization.slug,
        organizationName: connection.organization.name,
        providerKey: connection.providerKey,
        providerImplemented,
        status: connection.status,
        credentialPresent,
        credentialMode: credentialModeOf(connection.credentialRef),
        capabilities,
        idxAuthorized: policy.idxAuthorized === true,
        vowAuthorized: policy.vowAuthorized === true
          && (credentialModeOf(connection.credentialRef) !== "vendor" || agreement?.vowStatus === "ACTIVE"),
        lastVerifiedAt: connection.lastVerifiedAt?.toISOString() ?? null,
        providerAuthenticated,
        listingDataAuthorized: listingDataAuthorized({
          providerImplemented,
          status: connection.status,
          credentialPresent,
          providerAuthenticated,
          errorCode: connection.lastErrorCode,
          capabilityCount: capabilities.length,
          membershipStatus,
          idxAgreementActive,
        }),
        lastSuccessfulAccessAt: connection.lastSuccessfulAccessAt?.toISOString() ?? null,
        lastErrorCode: connection.lastErrorCode,
        membershipStatus,
        membershipIdentifier: membership?.membershipIdentifier ?? null,
        agreementIdentifier: agreement?.agreementIdentifier ?? null,
        vowAgreementIdentifier: agreement?.vowAgreementIdentifier ?? null,
        brokerageName: agreement?.brokerageName ?? null,
        idxAgreementStatus: agreement?.idxStatus ?? null,
        vowAgreementStatus: agreement?.vowStatus ?? null,
      };
    }),
  };
}

export async function saveMlsConnection(input: {
  db: PrismaClient;
  operatorId: string;
  workspaceId: string;
  organizationId: string;
  providerKey: string;
  capabilities: unknown;
  idxAuthorized: boolean;
  vowAuthorized: boolean;
  credentialMode?: unknown;
  credentials?: WorkspaceConnectionCredentials;
  encryptionKey?: Buffer;
}): Promise<ConnectionAdminView> {
  const workspace = await assertWorkspace(input.db, input.workspaceId);
  if (workspace.slug === HOUZZAT_WORKSPACE_SLUG) {
    throw new DataConnectionActionError(
      "Houzzat.com keeps its existing MLS integration. This connection was left unchanged.",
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
  const capabilities = parseCapabilities(input.capabilities);
  const agreement = await input.db.workspaceMlsAgreement.findUnique({
    where: {
      workspaceId_organizationId_providerKey: {
        workspaceId: input.workspaceId,
        organizationId: input.organizationId,
        providerKey: input.providerKey,
      },
    },
    select: { idxStatus: true, vowStatus: true },
  });
  const supplied = credentialsFromBody(input.credentials);
  const hasSecret = Object.values(supplied).some((value) => typeof value === "string" && value.trim().length > 0);
  const existing = await input.db.workspaceDataConnection.findUnique({
    where: {
      workspaceId_organizationId_providerKey: {
        workspaceId: input.workspaceId,
        organizationId: input.organizationId,
        providerKey: input.providerKey,
      },
    },
    select: { id: true, status: true, credentialRef: true },
  });
  const credentialMode = parseMlsCredentialMode(input.credentialMode)
    ?? credentialModeOf(existing?.credentialRef)
    ?? "workspace";
  if (
    credentialMode === "vendor"
    && (capabilities.includes("SOLD") || capabilities.includes("HISTORY"))
    && agreement?.vowStatus !== "ACTIVE"
  ) {
    throw new DataConnectionActionError(
      "SOLD and HISTORY require an independently active VOW agreement.",
      409,
      "VOW_AGREEMENT_NOT_ACTIVE",
    );
  }
  const policy: Policy = {
    idxAuthorized: credentialMode === "vendor"
      ? agreement?.idxStatus === "ACTIVE"
      : input.idxAuthorized === true,
    vowAuthorized: input.vowAuthorized === true
      && (credentialMode !== "vendor" || agreement?.vowStatus === "ACTIVE"),
  };
  if (credentialMode === "vendor") {
    const vendorRef = platformVendorCredentialRef(input.providerKey);
    if (!vendorRef || !vendorCredentialsConfigured(input.providerKey)) {
      throw new DataConnectionActionError(
        "Platform vendor credentials are not configured for this provider.",
        409,
        "VENDOR_CREDENTIALS_UNAVAILABLE",
      );
    }
    if (hasSecret) {
      throw new DataConnectionActionError(
        "Vendor credentials stay in platform storage and are not copied into this workspace.",
        409,
        "VENDOR_CREDENTIALS_NOT_COPIED",
      );
    }
  } else if (!platformCredentialReplacementAllowed(existing?.credentialRef, hasSecret)) {
    throw new DataConnectionActionError(
      "This connection uses the platform credential reference. It was left unchanged.",
      409,
      "PLATFORM_CREDENTIAL_PROTECTED",
    );
  }
  const verificationReset = hasSecret
    ? { lastVerifiedAt: null, lastErrorCode: provider.implemented ? null : "PROVIDER_NOT_IMPLEMENTED", status: "PENDING" as const }
    : provider.implemented
      ? {}
      : { lastErrorCode: "PROVIDER_NOT_IMPLEMENTED", status: "PENDING" as const };
  const connection = existing
    ? await input.db.workspaceDataConnection.update({
        where: { id: existing.id },
        data: {
          providerPolicy: policy,
          ...verificationReset,
        },
        select: { id: true },
      })
    : await input.db.workspaceDataConnection.create({
        data: {
          workspaceId: input.workspaceId,
          organizationId: input.organizationId,
          providerKey: input.providerKey,
          status: "PENDING",
          providerPolicy: policy,
          lastErrorCode: provider.implemented ? null : "PROVIDER_NOT_IMPLEMENTED",
        },
        select: { id: true },
      });
  await input.db.workspaceDataConnectionCapability.deleteMany({ where: { connectionId: connection.id } });
  if (capabilities.length > 0) {
    await input.db.workspaceDataConnectionCapability.createMany({
      data: capabilities.map((capability) => ({ connectionId: connection.id, capability })),
    });
  }
  const membership = await input.db.workspaceRealEstateOrganizationMembership.findUnique({
    where: {
      workspaceId_organizationId: {
        workspaceId: input.workspaceId,
        organizationId: input.organizationId,
      },
    },
    select: { id: true },
  });
  if (!membership) {
    await input.db.workspaceRealEstateOrganizationMembership.create({
      data: {
        workspaceId: input.workspaceId,
        organizationId: input.organizationId,
        status: "DECLARED",
      },
    });
  }
  if (credentialMode === "vendor") {
    const vendorRef = platformVendorCredentialRef(input.providerKey);
    await input.db.workspaceDataConnection.update({
      where: { id: connection.id },
      data: { credentialRef: vendorRef },
    });
  } else if (hasSecret) {
    const key = input.encryptionKey ?? requireConnectionEncryptionKey();
    const ciphertext = encryptConnectionCredentials(supplied, key);
    await input.db.workspaceDataConnectionSecret.upsert({
      where: { connectionId: connection.id },
      create: { connectionId: connection.id, ciphertext },
      update: { ciphertext },
    });
    await input.db.workspaceDataConnection.update({
      where: { id: connection.id },
      data: { credentialRef: workspaceSecretRef(connection.id) },
    });
  }
  await writePlatformAuditEvent(
    {
      actorOperatorId: input.operatorId,
      actorType: "OPERATOR",
      action: "data_connection.saved",
      entityType: "WorkspaceDataConnection",
      entityId: connection.id,
      summary: `Saved ${provider.label} configuration for this workspace.`,
      metadata: connectionAuditMetadata({
        workspaceId: input.workspaceId,
        organizationId: input.organizationId,
        providerKey: input.providerKey,
        implemented: provider.implemented,
        credentialPresent: credentialMode === "vendor" || hasSecret,
        capabilities,
      }),
    },
    input.db,
  );
  const view = await listMlsConnectionAdmin(input.db, input.workspaceId);
  const saved = view.connections.find((row) => row.id === connection.id);
  if (!saved) {
    throw new DataConnectionActionError("The connection could not be reloaded.", 500, "CONNECTION_RELOAD_FAILED");
  }
  return saved;
}

async function connectionForWorkspace(db: PrismaClient, workspaceId: string, connectionId: string) {
  const connection = await db.workspaceDataConnection.findFirst({
    where: { id: connectionId, workspaceId },
    select: {
      id: true,
      workspaceId: true,
      organizationId: true,
      providerKey: true,
      status: true,
      lastVerifiedAt: true,
      lastErrorCode: true,
      credentialRef: true,
      capabilities: { select: { capability: true } },
      secret: { select: { ciphertext: true } },
    },
  });
  if (!connection) {
    throw new DataConnectionActionError("That connection does not belong to this workspace.", 404, "CONNECTION_NOT_FOUND");
  }
  return connection;
}

export async function testMlsConnection(input: {
  db: PrismaClient;
  operatorId: string;
  workspaceId: string;
  connectionId: string;
  encryptionKey?: Buffer;
  fetchImpl?: typeof fetch;
}) {
  const workspace = await assertWorkspace(input.db, input.workspaceId);
  const connection = await connectionForWorkspace(input.db, input.workspaceId, input.connectionId);
  if (workspace.slug === HOUZZAT_WORKSPACE_SLUG) {
    throw new DataConnectionActionError(
      "Houzzat.com keeps its existing MLS integration. This connection was left unchanged.",
      409,
      "HOUZZAT_INTEGRATION_PROTECTED",
    );
  }
  if (!isImplementedMlsProvider(connection.providerKey)) {
    await input.db.workspaceDataConnection.update({
      where: { id: connection.id },
      data: { lastErrorCode: "PROVIDER_NOT_IMPLEMENTED", status: "PENDING" },
    });
    throw new DataConnectionActionError(
      "This provider is listed for planning only and cannot be tested yet.",
      409,
      "PROVIDER_NOT_IMPLEMENTED",
    );
  }
  let credentials: WorkspaceConnectionCredentials;
  if (isPlatformVendorCredentialRef(connection.credentialRef)) {
    const vendor = connection.providerKey === "proptx" ? getPropTxIdxConfig() : null;
    if (!vendor) {
      throw new DataConnectionActionError(
        "Platform vendor credentials are not configured for this provider.",
        409,
        "VENDOR_CREDENTIALS_UNAVAILABLE",
      );
    }
    credentials = {
      endpointUrl: vendor.endpointUrl,
      tokenId: vendor.tokenId,
      bearerToken: vendor.bearerToken,
    };
  } else {
    if (!connection.secret) {
      throw new DataConnectionActionError("Save credentials before testing the connection.", 409, "MISSING_CREDENTIALS");
    }
    let key: Buffer;
    try {
      key = input.encryptionKey ?? requireConnectionEncryptionKey();
    } catch {
      throw new DataConnectionActionError(
        "Workspace credential storage is not configured. The existing connection was left unchanged.",
        503,
        "CREDENTIAL_KEY_UNAVAILABLE",
      );
    }
    try {
      credentials = decryptConnectionCredentials(connection.secret.ciphertext, key);
    } catch {
      throw new DataConnectionActionError(
        "The stored workspace credential could not be read. The connection status was left unchanged.",
        409,
        "CREDENTIAL_UNREADABLE",
      );
    }
  }
  const result = connection.providerKey === "proptx"
    ? await testPropTxConnection(credentials, input.fetchImpl)
    : { ok: false as const, code: "PROVIDER_NOT_IMPLEMENTED" as const };
  if (!result.ok) {
    await input.db.workspaceDataConnection.update({
      where: { id: connection.id },
      data: { lastErrorCode: result.code, status: connection.status === "ACTIVE" ? "FAILED" : connection.status },
    });
    await writePlatformAuditEvent(
      {
        actorOperatorId: input.operatorId,
        actorType: "OPERATOR",
        action: "data_connection.tested",
        entityType: "WorkspaceDataConnection",
        entityId: connection.id,
        summary: "Provider authentication failed. Listing authorization was not granted.",
        metadata: { workspaceId: input.workspaceId, code: result.code },
      },
      input.db,
    );
    throw new DataConnectionActionError("The connection test failed.", 422, result.code);
  }
  const now = new Date();
  await input.db.workspaceDataConnection.update({
    where: { id: connection.id },
    data: {
      lastErrorCode: null,
      lastVerifiedAt: now,
      lastSuccessfulAccessAt: now,
    },
  });
  await writePlatformAuditEvent(
    {
      actorOperatorId: input.operatorId,
      actorType: "OPERATOR",
      action: "data_connection.tested",
      entityType: "WorkspaceDataConnection",
      entityId: connection.id,
      summary: "Provider authentication succeeded. Listing authorization was not changed.",
      metadata: { workspaceId: input.workspaceId, code: "OK" },
    },
    input.db,
  );
  return {
    ok: true as const,
    providerAuthenticatedAt: now.toISOString(),
    listingDataAuthorized: connection.status === "ACTIVE",
  };
}

export async function activateMlsConnection(input: {
  db: PrismaClient;
  operatorId: string;
  workspaceId: string;
  connectionId: string;
}) {
  const workspace = await assertWorkspace(input.db, input.workspaceId);
  if (workspace.slug === HOUZZAT_WORKSPACE_SLUG) {
    throw new DataConnectionActionError(
      "Houzzat.com keeps its existing MLS integration. This connection was left unchanged.",
      409,
      "HOUZZAT_INTEGRATION_PROTECTED",
    );
  }
  const connection = await connectionForWorkspace(input.db, input.workspaceId, input.connectionId);
  const membership = await input.db.workspaceRealEstateOrganizationMembership.findUnique({
    where: {
      workspaceId_organizationId: {
        workspaceId: input.workspaceId,
        organizationId: connection.organizationId,
      },
    },
    select: { status: true },
  });
  const agreement = await input.db.workspaceMlsAgreement.findUnique({
    where: {
      workspaceId_organizationId_providerKey: {
        workspaceId: input.workspaceId,
        organizationId: connection.organizationId,
        providerKey: connection.providerKey,
      },
    },
    select: { idxStatus: true },
  });
  const decision = evaluateLiveConnectionActivation({
    providerImplemented: isImplementedMlsProvider(connection.providerKey),
    credentialPresent: credentialPresentFor({
      credentialRef: connection.credentialRef,
      hasSecret: Boolean(connection.secret),
      providerKey: connection.providerKey,
    }),
    verified: Boolean(connection.lastVerifiedAt),
    errorCode: connection.lastErrorCode,
    capabilityCount: connection.capabilities.length,
    membershipStatus: membership?.status ?? null,
    idxAgreementActive: vendorAgreementRequired({
      workspaceSlug: workspace.slug,
      credentialRef: connection.credentialRef,
    })
      ? idxAgreementAllowsAccess(agreement?.idxStatus)
      : undefined,
  });
  if (!decision.ok) {
    throw new DataConnectionActionError(decision.message, 409, decision.code);
  }
  await input.db.workspaceDataConnection.update({
    where: { id: connection.id },
    data: { status: "ACTIVE" },
  });
  await writePlatformAuditEvent(
    {
      actorOperatorId: input.operatorId,
      actorType: "OPERATOR",
      action: "data_connection.activated",
      entityType: "WorkspaceDataConnection",
      entityId: connection.id,
      summary: "Live MLS connection activated for this workspace.",
      metadata: { workspaceId: input.workspaceId, providerKey: connection.providerKey },
    },
    input.db,
  );
  return { status: "ACTIVE" as const };
}

export async function setMlsConnectionStatus(input: {
  db: PrismaClient;
  operatorId: string;
  workspaceId: string;
  connectionId: string;
  status: "SUSPENDED" | "DISCONNECTED";
}) {
  const workspace = await assertWorkspace(input.db, input.workspaceId);
  if (workspace.slug === HOUZZAT_WORKSPACE_SLUG) {
    throw new DataConnectionActionError(
      "Houzzat.com keeps its existing MLS integration. This connection was left unchanged.",
      409,
      "HOUZZAT_INTEGRATION_PROTECTED",
    );
  }
  const connection = await connectionForWorkspace(input.db, input.workspaceId, input.connectionId);
  await input.db.workspaceDataConnection.update({
    where: { id: connection.id },
    data: { status: input.status },
  });
  await writePlatformAuditEvent(
    {
      actorOperatorId: input.operatorId,
      actorType: "OPERATOR",
      action: input.status === "SUSPENDED" ? "data_connection.suspended" : "data_connection.disconnected",
      entityType: "WorkspaceDataConnection",
      entityId: connection.id,
      summary: input.status === "SUSPENDED"
        ? "MLS connection suspended."
        : "MLS connection disconnected.",
      metadata: { workspaceId: input.workspaceId, status: input.status },
    },
    input.db,
  );
  return { status: input.status };
}
