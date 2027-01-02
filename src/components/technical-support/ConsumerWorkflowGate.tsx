"use client";

import { useTechnicalStaffSession } from "@/hooks/use-technical-staff-session";

/** Hide consumer prompts and sync widgets for TechnicalStaff identities. */
export function ConsumerWorkflowGate({
  children,
}: {
  children: React.ReactNode;
}) {
  const isTechnicalStaff = useTechnicalStaffSession();
  if (isTechnicalStaff) return null;
  return children;
}
