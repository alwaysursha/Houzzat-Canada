/**
 * Advanced Lead Creation V2 stays off unless the server is explicitly opted in
 * and the signed-in agent is on the allow list. Every other agent keeps the
 * existing name/email/phone create path.
 *
 * ADVANCED_LEAD_V2=1
 * ADVANCED_LEAD_V2_AGENT_EMAILS=agent@houzzat.ca
 *
 * Category mail stays off unless ADVANCED_LEAD_V2_EMAIL_ACTIVATION=1.
 * That second switch is separate so a form test cannot start buyer or seller
 * alerts.
 */

function allowList(): Set<string> {
  return new Set(
    (process.env.ADVANCED_LEAD_V2_AGENT_EMAILS ?? "")
      .split(",")
      .map((email) => email.trim().toLowerCase())
      .filter((email) => email.length > 0),
  );
}

export function advancedLeadV2EnabledForAgent(
  email: string | null | undefined,
): boolean {
  if (process.env.ADVANCED_LEAD_V2 !== "1") return false;
  const normalized = email?.trim().toLowerCase() ?? "";
  if (!normalized) return false;
  return allowList().has(normalized);
}

export function advancedLeadEmailActivationEnabled(): boolean {
  return (
    process.env.ADVANCED_LEAD_V2 === "1" &&
    process.env.ADVANCED_LEAD_V2_EMAIL_ACTIVATION === "1"
  );
}
