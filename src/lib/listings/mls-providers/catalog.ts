/**
 * MLS provider catalog for Master Admin.
 * `implemented` is the only signal that a provider can be tested or activated.
 * A dropdown entry is not a working integration.
 */

export const MLS_PROVIDER_KEYS = [
  "proptx",
  "crea-ddf",
  "bridge",
  "mls-grid",
  "trestle",
  "spark",
  "other-reso",
] as const;

export type MlsProviderKey = (typeof MLS_PROVIDER_KEYS)[number];

export type MlsCredentialField =
  | "endpointUrl"
  | "tokenId"
  | "bearerToken"
  | "apiKey"
  | "oauthClientId"
  | "oauthClientSecret";

export type MlsProviderDefinition = {
  key: MlsProviderKey;
  label: string;
  implemented: boolean;
  summary: string;
  credentialFields: readonly MlsCredentialField[];
  supportsIdxVow: boolean;
};

export const MLS_PROVIDER_CATALOG: readonly MlsProviderDefinition[] = [
  {
    key: "proptx",
    label: "PropTx",
    implemented: true,
    summary: "Implemented. Uses either the platform vendor token or this workspace's own PropTx credentials, plus the existing entitlement resolver.",
    credentialFields: ["endpointUrl", "tokenId", "bearerToken"],
    supportsIdxVow: true,
  },
  {
    key: "crea-ddf",
    label: "CREA DDF",
    implemented: false,
    summary: "Catalog entry only. Connection test and activation are unavailable.",
    credentialFields: ["endpointUrl", "apiKey"],
    supportsIdxVow: false,
  },
  {
    key: "bridge",
    label: "Bridge Interactive",
    implemented: false,
    summary: "Catalog entry only. Connection test and activation are unavailable.",
    credentialFields: ["endpointUrl", "apiKey"],
    supportsIdxVow: false,
  },
  {
    key: "mls-grid",
    label: "MLS Grid",
    implemented: false,
    summary: "Catalog entry only. Connection test and activation are unavailable.",
    credentialFields: ["endpointUrl", "bearerToken"],
    supportsIdxVow: false,
  },
  {
    key: "trestle",
    label: "Trestle",
    implemented: false,
    summary: "Catalog entry only. Connection test and activation are unavailable.",
    credentialFields: ["endpointUrl", "oauthClientId", "oauthClientSecret"],
    supportsIdxVow: false,
  },
  {
    key: "spark",
    label: "Spark API",
    implemented: false,
    summary: "Catalog entry only. Connection test and activation are unavailable.",
    credentialFields: ["endpointUrl", "apiKey"],
    supportsIdxVow: false,
  },
  {
    key: "other-reso",
    label: "Other RESO provider",
    implemented: false,
    summary: "Reserved for a future RESO Web API adapter. Not functional.",
    credentialFields: ["endpointUrl", "bearerToken"],
    supportsIdxVow: false,
  },
];

export function mlsProviderDefinition(key: string): MlsProviderDefinition | null {
  return MLS_PROVIDER_CATALOG.find((provider) => provider.key === key) ?? null;
}

export function isImplementedMlsProvider(key: string): boolean {
  return mlsProviderDefinition(key)?.implemented === true;
}
