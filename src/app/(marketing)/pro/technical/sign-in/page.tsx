import type { Metadata } from "next";
import { headers } from "next/headers";
import { notFound, redirect } from "next/navigation";
import { HouzzatProMark } from "@/components/auth/HouzzatProMark";
import { HouzzatProWordmark } from "@/components/auth/HouzzatProWordmark";
import { TechnicalStaffSignInForm } from "@/components/technical-support/TechnicalStaffSignInForm";
import { auth } from "@/lib/auth";
import { isTechnicalStaffAuthHost } from "@/lib/technical-support/staff-auth";
import { loadActiveTechnicalStaffForUser } from "@/lib/technical-support/session";
import { TECHNICAL_STAFF_PORTAL_PATH } from "@/lib/technical-support/credentials-constants";

export const metadata: Metadata = {
  title: "Technical Staff sign in — HouzzatPRO",
  robots: { index: false, follow: false },
};

export const dynamic = "force-dynamic";

export default async function TechnicalStaffSignInPage() {
  const headerStore = await headers();
  const hostname = headerStore.get("host")?.split(":")[0] ?? "";
  if (!isTechnicalStaffAuthHost(hostname)) {
    notFound();
  }

  const session = await auth();
  if (session?.user?.id) {
    const staff = await loadActiveTechnicalStaffForUser(session.user.id);
    if (staff && staff.status === "ACTIVE" && !staff.user.disabledAt) {
      redirect(TECHNICAL_STAFF_PORTAL_PATH);
    }
  }

  return (
    <div className="relative flex min-h-dvh flex-col bg-[linear-gradient(165deg,#96F0D8_0%,#63D9BD_42%,#2FC3A2_100%)] px-5 pb-[max(1.75rem,env(safe-area-inset-bottom))] pt-[max(2.5rem,env(safe-area-inset-top))]">
      <div className="mx-auto flex w-full max-w-md flex-1 flex-col justify-center">
        <div className="text-center">
          <div className="flex flex-col items-center gap-2">
            <HouzzatProMark size={84} className="drop-shadow-md" />
            <HouzzatProWordmark size="xl" tone="dark" className="text-[#14201C]" />
          </div>
          <p className="mt-3 text-base font-semibold tracking-tight text-[#0B5C49]">
            Technical Staff Login
          </p>
          <p className="mt-1.5 text-sm leading-relaxed text-[#0B5C49]/75">
            Sign in to the HouzzatPRO technical support portal. Tenant access
            still requires MFA.
          </p>
        </div>

        <div className="mt-8 rounded-2xl border border-white/35 bg-white/20 p-5 shadow-[0_18px_50px_rgb(11_92_73_/0.12)] backdrop-blur-md sm:p-6">
          <TechnicalStaffSignInForm />
        </div>
      </div>
    </div>
  );
}
