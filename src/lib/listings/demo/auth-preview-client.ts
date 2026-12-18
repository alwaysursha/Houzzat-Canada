import { isSyntheticDemoListing } from "@/lib/listings/demo/policy";

export const DEMO_AUTH_PREVIEW_PATH = "/api/listings/demo-auth-preview";

type OpenAuth = (options: {
  mode?: "sign-in" | "sign-up";
  callbackUrl: string;
}) => void;

/**
 * Opens the existing sign-in popup for a synthetic demo MLS number.
 * Does not store a capture intent and does not write a saved listing or watch.
 * A failed or negative mode check leaves the popup closed.
 */
export async function openSyntheticDemoSignInPreview(input: {
  mlsNumber: string;
  callbackUrl: string;
  openAuth: OpenAuth;
  confirm?: (mlsNumber: string) => Promise<boolean>;
}): Promise<boolean> {
  if (!isSyntheticDemoListing({ mlsNumber: input.mlsNumber })) return false;
  const confirm = input.confirm ?? confirmSyntheticDemoAuthPreview;
  let allowed = false;
  try {
    allowed = await confirm(input.mlsNumber);
  } catch {
    return false;
  }
  if (!allowed) return false;
  input.openAuth({ mode: "sign-in", callbackUrl: input.callbackUrl });
  return true;
}

export async function confirmSyntheticDemoAuthPreview(
  mlsNumber: string,
): Promise<boolean> {
  const response = await fetch(
    `${DEMO_AUTH_PREVIEW_PATH}?mlsNumber=${encodeURIComponent(mlsNumber)}`,
    {
      method: "GET",
      credentials: "same-origin",
      cache: "no-store",
    },
  );
  if (!response.ok) return false;
  const data: unknown = await response.json();
  return (
    !!data &&
    typeof data === "object" &&
    "preview" in data &&
    data.preview === true
  );
}
