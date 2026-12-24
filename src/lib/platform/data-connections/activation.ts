export function evaluateLiveConnectionActivation(input: {
  providerImplemented: boolean;
  credentialPresent: boolean;
  verified: boolean;
  errorCode: string | null;
  capabilityCount: number;
  membershipStatus: string | null;
  idxAgreementActive?: boolean;
}): { ok: true } | { ok: false; code: string; message: string } {
  if (!input.providerImplemented) {
    return {
      ok: false,
      code: "PROVIDER_NOT_IMPLEMENTED",
      message: "This provider is not implemented and cannot be activated.",
    };
  }
  if (!input.credentialPresent) {
    return {
      ok: false,
      code: "MISSING_CREDENTIALS",
      message: "Credentials are required before activation.",
    };
  }
  if (!input.verified || input.errorCode) {
    return {
      ok: false,
      code: "CONNECTION_NOT_VERIFIED",
      message: "Provider authentication has not succeeded. Authentication does not grant listing data.",
    };
  }
  if (input.capabilityCount < 1) {
    return {
      ok: false,
      code: "MISSING_CAPABILITIES",
      message: "Select at least one listing capability.",
    };
  }
  if (input.membershipStatus !== "VERIFIED") {
    return {
      ok: false,
      code: "MEMBERSHIP_NOT_VERIFIED",
      message: "The board membership must be verified before live inventory can be enabled.",
    };
  }
  if (input.idxAgreementActive === false) {
    return {
      ok: false,
      code: "IDX_AGREEMENT_NOT_ACTIVE",
      message: "An active IDX agreement is required before this workspace can use vendor MLS access.",
    };
  }
  return { ok: true };
}

/** HTTP credential check succeeded. This is not listing authorization. */
export function providerAuthenticationSucceeded(input: {
  authenticatedAt: Date | null;
  errorCode: string | null;
}): boolean {
  return input.authenticatedAt != null && input.errorCode == null;
}

/**
 * Listing data is authorized only after activation.
 * A successful provider test, by itself, leaves this false.
 */
export function listingDataAuthorized(input: {
  providerImplemented: boolean;
  status: string;
  credentialPresent: boolean;
  providerAuthenticated: boolean;
  errorCode: string | null;
  capabilityCount: number;
  membershipStatus: string | null;
  idxAgreementActive?: boolean;
}): boolean {
  return input.status === "ACTIVE"
    && input.providerImplemented
    && input.credentialPresent
    && input.providerAuthenticated
    && input.errorCode == null
    && input.capabilityCount > 0
    && input.membershipStatus === "VERIFIED"
    && input.idxAgreementActive !== false;
}

export function platformCredentialReplacementAllowed(
  credentialRef: string | null | undefined,
  replacingSecret: boolean,
): boolean {
  if (!replacingSecret) return true;
  return !credentialRef?.startsWith("platform-env:");
}

export function connectionAuditMetadata(input: {
  workspaceId: string;
  organizationId: string;
  providerKey: string;
  implemented: boolean;
  credentialPresent: boolean;
  capabilities: readonly string[];
}) {
  return {
    workspaceId: input.workspaceId,
    organizationId: input.organizationId,
    providerKey: input.providerKey,
    implemented: input.implemented,
    credentialPresent: input.credentialPresent,
    capabilities: [...input.capabilities],
  };
}
