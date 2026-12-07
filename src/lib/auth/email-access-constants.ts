/** Client-safe names. No tokens, hashing, or database access. */

export const EMAIL_ACCESS_PROVIDER_ID = "email-access";
export const EMAIL_ACCESS_COOKIE = "houzzat_email_access";
export const EMAIL_ACCESS_OTP_OFFER_COOKIE = "houzzat_otp_offer";

/** Listing and search pages stay public when an email token is expired or used. */
export function isPublicEmailDestination(path: string): boolean {
  const pathname = (path.split("?")[0] ?? path).replace(/\/+$/, "") || "/";
  return (
    pathname === "/listing" ||
    pathname.startsWith("/listing/") ||
    pathname === "/search" ||
    pathname.startsWith("/search/")
  );
}
