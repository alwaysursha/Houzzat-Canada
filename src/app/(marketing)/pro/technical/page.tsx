import { redirect } from "next/navigation";
import { TechnicalAccessConsole } from "@/components/technical-support/TechnicalAccessConsole";
import { auth } from "@/lib/auth";
import { loadActiveTechnicalStaffForUser } from "@/lib/technical-support/session";
import { readVerifiedMfaStaffId } from "@/lib/technical-support/mfa";
import { readTechnicalAccessGlobalDisabled } from "@/lib/technical-support/session";

export const dynamic = "force-dynamic";

export default async function TechnicalAccessPage() {
  const session = await auth();
  if (!session?.user?.id) {
    redirect("/pro/sign-in?callbackUrl=/pro/technical");
  }
  const staff = await loadActiveTechnicalStaffForUser(session.user.id);
  if (!staff || staff.status !== "ACTIVE" || staff.user.disabledAt) {
    redirect("/pro/sign-in?callbackUrl=/pro/technical");
  }
  const mfaVerified = (await readVerifiedMfaStaffId()) === staff.id;
  const globalDisabled = await readTechnicalAccessGlobalDisabled();
  return (
    <TechnicalAccessConsole
      email={staff.user.email}
      mfaEnabled={Boolean(staff.mfaEnabledAt)}
      mfaVerified={mfaVerified}
      globalDisabled={globalDisabled}
    />
  );
}
