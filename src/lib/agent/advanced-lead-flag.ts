/**
 * Advanced Lead Creation V2 stays off unless ADVANCED_LEAD_V2 is exactly "1".
 *
 * ADVANCED_LEAD_V2_AGENT_EMAILS chooses who can use it:
 * - unset or empty does not enable anyone
 * - a comma-separated list enables only those agent emails
 * - a list containing "*" enables every signed-in agent
 *
 * Category mail stays off unless ADVANCED_LEAD_V2_EMAIL_ACTIVATION is also "1".
 */

export type AdvancedLeadAllowMode =
  | { mode: "off" }
  | { mode: "allowlist"; emails: Set<string> }
  | { mode: "all_agents" };

function allowListFrom(env: NodeJS.ProcessEnv): Set<string> {
  return new Set(
    (env.ADVANCED_LEAD_V2_AGENT_EMAILS ?? "")
      .split(",")
      .map((email) => email.trim().toLowerCase())
      .filter((email) => email.length > 0),
  );
}

export function advancedLeadAllowMode(
  env: NodeJS.ProcessEnv = process.env,
): AdvancedLeadAllowMode {
  if (env.ADVANCED_LEAD_V2 !== "1") return { mode: "off" };
  const emails = allowListFrom(env);
  if (emails.size === 0) return { mode: "off" };
  if (emails.has("*")) return { mode: "all_agents" };
  return { mode: "allowlist", emails };
}

export function advancedLeadV2EnabledForAgent(
  email: string | null | undefined,
  env: NodeJS.ProcessEnv = process.env,
): boolean {
  const mode = advancedLeadAllowMode(env);
  switch (mode.mode) {
    case "off":
      return false;
    case "all_agents":
      return (email?.trim().length ?? 0) > 0;
    case "allowlist": {
      const normalized = email?.trim().toLowerCase() ?? "";
      if (!normalized) return false;
      return mode.emails.has(normalized);
    }
    default: {
      const _exhaustive: never = mode;
      return _exhaustive;
    }
  }
}

export function advancedLeadEmailActivationEnabled(
  env: NodeJS.ProcessEnv = process.env,
): boolean {
  return (
    env.ADVANCED_LEAD_V2 === "1" &&
    env.ADVANCED_LEAD_V2_EMAIL_ACTIVATION === "1"
  );
}
