"use client";

import { useSession } from "next-auth/react";

/** Client hint from the session JWT. Server APIs still check TechnicalStaff. */
export function useTechnicalStaffSession(): boolean {
  const { data } = useSession();
  return Boolean(data?.user?.isTechnicalStaff);
}
