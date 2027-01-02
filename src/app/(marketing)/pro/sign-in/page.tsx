import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { HouzzatProSignInScreen } from "@/components/auth/HouzzatProSignInScreen";
import {
  TECHNICAL_STAFF_PORTAL_PATH,
  TECHNICAL_STAFF_SIGN_IN_PATH,
} from "@/lib/technical-support/credentials-constants";

export const metadata: Metadata = {
  title: "Sign in — HouzzatPro",
  robots: { index: false, follow: false },
};

/** Dedicated staff sign-in for HouzzatPro (native + web). */
export default async function HouzzatProSignInPage({
  searchParams,
}: {
  searchParams: Promise<{ callbackUrl?: string }>;
}) {
  const params = await searchParams;
  const callbackUrl = params.callbackUrl ?? "";
  if (
    callbackUrl === TECHNICAL_STAFF_PORTAL_PATH ||
    callbackUrl.startsWith(`${TECHNICAL_STAFF_PORTAL_PATH}/`)
  ) {
    redirect(TECHNICAL_STAFF_SIGN_IN_PATH);
  }
  return <HouzzatProSignInScreen />;
}
