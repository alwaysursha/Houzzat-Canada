/**
 * CMA Studio staging is a platform host, not a customer website.
 * Production deployments do not set the staging branch id, so these
 * guards stay inactive there.
 */

export const CMA_STAGING_PUBLIC_HOSTNAME = "staging.houzzatpro.com";
export const CMA_STAGING_BRANCH_ID = "br-divine-base-axlbztal";

export function isCmaStagingHostname(raw: string | null | undefined): boolean {
  const host = raw?.trim().toLowerCase().replace(/\.$/, "").split(":")[0] ?? "";
  return host === CMA_STAGING_PUBLIC_HOSTNAME;
}

export function isIsolatedCmaStagingRuntime(
  env: NodeJS.ProcessEnv = process.env,
): boolean {
  return env.STAGING_DATABASE_BRANCH_ID === CMA_STAGING_BRANCH_ID;
}
