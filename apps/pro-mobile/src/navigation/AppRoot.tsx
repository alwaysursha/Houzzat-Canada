/**
 * Phase 1 — AppRoot hosts existing role shells without migrating their internals.
 *
 * Role selection remains driven by auth-controller membership (WorkspaceMember.role).
 * Navigation is never authority for workspace or role.
 */

import React, { useEffect, useRef } from "react";
import { promptPlayAppUpdate } from "../lib/play-app-update";
import { clearIntegratedWebSession } from "../lib/web-crm-native";
import { AccessUnavailableScreen } from "../screens/AccessUnavailableScreen";
import { AgentShell } from "../screens/AgentShell";
import { CommandCentreShell } from "../screens/CommandCentreShell";
import { useAuth } from "../state/AuthContext";

export function AppRoot() {
  const { user, activeWorkspace, activeMembership } = useAuth();
  const role = activeMembership?.role;
  const identity = `${user?.id ?? ""}:${activeWorkspace?.id ?? ""}`;
  const previousIdentity = useRef(identity);

  useEffect(() => {
    if (previousIdentity.current === identity) return;
    previousIdentity.current = identity;
    clearIntegratedWebSession();
  }, [identity]);

  useEffect(() => {
    void promptPlayAppUpdate();
  }, []);

  if (role === "AGENT" || (role as string) === "MEMBER") {
    return <AgentShell />;
  }
  if (role === "OWNER" || role === "ADMIN") {
    return <CommandCentreShell />;
  }
  return <AccessUnavailableScreen />;
}
