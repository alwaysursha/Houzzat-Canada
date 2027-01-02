"use client";

import { useEffect, useRef } from "react";
import { useSession } from "next-auth/react";
import { useTechnicalStaffSession } from "@/hooks/use-technical-staff-session";
import {
  clearLocalRecentViews,
  readLocalRecentViews,
} from "@/lib/recent-views-local";

/**
 * After sign-in / sign-up, push guest local recent views into the account DB
 * and clear localStorage.
 */
export function RecentViewsSync() {
  const { status } = useSession();
  const isTechnicalStaff = useTechnicalStaffSession();
  const syncedRef = useRef(false);

  useEffect(() => {
    if (status === "unauthenticated") {
      syncedRef.current = false;
      return;
    }
    if (status !== "authenticated" || isTechnicalStaff || syncedRef.current) return;

    const local = readLocalRecentViews();
    if (local.length === 0) {
      syncedRef.current = true;
      return;
    }

    syncedRef.current = true;
    void (async () => {
      try {
        const res = await fetch("/api/account/recent-views/sync", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            mlsNumbers: local.map((row) => row.mlsNumber),
          }),
        });
        if (res.ok) clearLocalRecentViews();
        else syncedRef.current = false;
      } catch {
        syncedRef.current = false;
      }
    })();
  }, [status, isTechnicalStaff]);

  return null;
}
