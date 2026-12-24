/**
 * Platform-managed vendor credentials.
 * Tokens stay in the existing PropTx environment configuration.
 * Workspaces receive an opaque credentialRef only.
 */
import {
  MLS_PROVIDER_KEYS,
  type MlsProviderKey,
} from "@/lib/listings/mls-providers/catalog";
import { getPropTxIdxConfig } from "@/lib/proptx/config";

function isMlsProviderKey(value: string): value is MlsProviderKey {
  return (MLS_PROVIDER_KEYS as readonly string[]).includes(value);
}

export const PLATFORM_VENDOR_CREDENTIAL_PREFIX = "platform-env:";
export const HOUZZAT_WORKSPACE_SLUG = "houzzat";
export const PROPTX_VENDOR_CREDENTIAL_REF = "platform-env:proptx";

export type MlsCredentialMode = "vendor" | "workspace";

export function isPlatformVendorCredentialRef(credentialRef: string | null | undefined): boolean {
  return Boolean(credentialRef?.startsWith(PLATFORM_VENDOR_CREDENTIAL_PREFIX));
}

export function platformVendorCredentialRef(providerKey: string): string | null {
  if (providerKey === "proptx") return PROPTX_VENDOR_CREDENTIAL_REF;
  return null;
}

export function vendorCredentialsConfigured(providerKey: string): boolean {
  if (!isMlsProviderKey(providerKey)) return false;
  switch (providerKey) {
    case "proptx":
      return getPropTxIdxConfig() != null;
    case "crea-ddf":
    case "bridge":
    case "mls-grid":
    case "trestle":
    case "spark":
    case "other-reso":
      return false;
    default: {
      const _exhaustive: never = providerKey;
      return _exhaustive;
    }
  }
}

export function parseMlsCredentialMode(value: unknown): MlsCredentialMode | null {
  if (value === "vendor" || value === "workspace") return value;
  return null;
}

/**
 * Houzzat.com keeps its existing platform-env PropTx connection.
 * Other workspaces that use the vendor token need an ACTIVE IDX agreement.
 */
export function vendorAgreementRequired(input: {
  workspaceSlug: string;
  credentialRef: string | null | undefined;
}): boolean {
  return isPlatformVendorCredentialRef(input.credentialRef)
    && input.workspaceSlug !== HOUZZAT_WORKSPACE_SLUG;
}

export function idxAgreementAllowsAccess(status: string | null | undefined): boolean {
  return status === "ACTIVE";
}

export function vowAgreementAllowsAccess(status: string | null | undefined): boolean {
  return status === "ACTIVE";
}

export const VOW_LISTING_CAPABILITIES = ["SOLD", "HISTORY"] as const;
