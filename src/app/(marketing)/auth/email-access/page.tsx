import type { Metadata } from "next";
import { EmailAccessConfirm } from "@/components/auth/EmailAccessConfirm";
import { safeInternalCallbackUrl } from "@/lib/auth/safe-callback-url";

export const metadata: Metadata = {
  title: "Continue",
  robots: { index: false, follow: false },
  referrer: "no-referrer",
};

export default async function EmailAccessPage({
  searchParams,
}: {
  searchParams: Promise<{ next?: string }>;
}) {
  const params = await searchParams;
  const nextPath = safeInternalCallbackUrl(params.next, "/");
  return <EmailAccessConfirm nextPath={nextPath} />;
}
