import { redirect } from "next/navigation";
import { TechnicalAccessConsole } from "@/components/technical-support/TechnicalAccessConsole";
import { auth } from "@/lib/auth";
import { loadActiveTechnicalStaffForUser } from "@/lib/technical-support/session";
import { readVerifiedMfaStaffId } from "@/lib/technical-support/mfa";
import { readTechnicalAccessGlobalDisabled } from "@/lib/technical-support/session";
import { TECHNICAL_STAFF_SIGN_IN_PATH } from "@/lib/technical-support/credentials-constants";

export const dynamic = "force-dynamic";

export default async function TechnicalAccessPage() {
  const session = await auth();
  if (!session?.user?.id) {
    redirect(TECHNICAL_STAFF_SIGN_IN_PATH);
  }
  const staff = await loadActiveTechnicalStaffForUser(session.user.id);
  if (!staff || staff.status !== "ACTIVE" || staff.user.disabledAt) {
    redirect(TECHNICAL_STAFF_SIGN_IN_PATH);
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
