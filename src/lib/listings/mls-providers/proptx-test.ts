/**
 * Test a workspace's own PropTx credentials.
 * Does not read Houzzat platform PropTx environment variables.
 */
import type { WorkspaceConnectionCredentials } from "@/lib/tenancy/data-connection/secrets";

export type PropTxConnectionTestResult =
  | { ok: true }
  | { ok: false; code: "MISSING_CREDENTIALS" | "INVALID_CREDENTIALS" | "CONNECTION_FAILED" };

export async function testPropTxConnection(
  credentials: WorkspaceConnectionCredentials,
  fetchImpl: typeof fetch = fetch,
): Promise<PropTxConnectionTestResult> {
  const endpointUrl = credentials.endpointUrl?.trim().replace(/\/+$/, "") ?? "";
  const bearerToken = credentials.bearerToken?.trim() ?? "";
  const tokenId = credentials.tokenId?.trim() ?? "";
  if (!endpointUrl || !bearerToken || !tokenId) {
    return { ok: false, code: "MISSING_CREDENTIALS" };
  }
  try {
    const response = await fetchImpl(endpointUrl, {
      method: "GET",
      headers: {
        Authorization: `Bearer ${bearerToken}`,
        TokenId: tokenId,
        Accept: "application/json",
      },
      signal: AbortSignal.timeout(8000),
    });
    if (response.status === 401 || response.status === 403) {
      return { ok: false, code: "INVALID_CREDENTIALS" };
    }
    if (response.status >= 500) {
      return { ok: false, code: "CONNECTION_FAILED" };
    }
    return { ok: true };
  } catch {
    return { ok: false, code: "CONNECTION_FAILED" };
  }
}
