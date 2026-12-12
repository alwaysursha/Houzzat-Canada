/**
 * Mobile manual lead creation.
 * Workspace comes from the authenticated mobile session. The body is the
 * shared Advanced Lead V2 request, and the lead is created by the same
 * service the website uses.
 */

import type { WelcomeEmailStatus } from "@/lib/agent/advanced-lead-welcome";
import type { sendAdvancedLeadWelcomeEmail } from "@/lib/agent/advanced-lead-welcome-send";
import {
  isLeadAlreadyExistsError,
  visibleDuplicateMatches,
  type DuplicateMatch,
} from "@/lib/agent/advanced-lead-duplicates";
import { advancedLeadV2EnabledForAgent } from "@/lib/agent/advanced-lead-flag";
import {
  parseAdvancedLeadRequest,
  type AdvancedLeadRequest,
} from "@/lib/agent/advanced-lead-request";
import {
  duplicateResponse,
  type AdvancedLeadCreateResult,
} from "@/lib/agent/create-advanced-manual-lead";
import { canAccessLeadForMobileCallOutcome } from "@/lib/agent/call-outcome-mobile-context";
import { isAmbiguousLeadIdentityError } from "@/lib/agent/lead-identity";
import type { CrmScopeContext } from "@/lib/crm-read-scope";
import type {
  MobileWorkspaceAccessErr,
  MobileWorkspaceAccessOk,
} from "@/lib/mobile/v2/workspace-access";
import { isInvalidContactPhoneError } from "@/lib/sms/e164";
import { detectClientWorkspaceOverride } from "@/lib/tenancy/public-lead-workspace";
import {
  httpStatusForPublicLeadRoutingError,
  PublicLeadRoutingError,
} from "@/lib/workspace-lead-desk";

export const MOBILE_LEAD_CREATED_MESSAGE = "Lead created.";

type WelcomeSender = (
  input: Parameters<typeof sendAdvancedLeadWelcomeEmail>[0],
) => Promise<WelcomeEmailStatus>;

type LeadCreator = (input: {
  workspaceId: string;
  organizationId: string;
  agentId: string;
  request: AdvancedLeadRequest;
}) => Promise<AdvancedLeadCreateResult>;

export type MobileLeadHttpResult = {
  status: number;
  body:
    | {
        ok: true;
        message: typeof MOBILE_LEAD_CREATED_MESSAGE;
        leadId: string;
        customerId: string | null;
        created: true;
        profiles: { buyer: boolean; seller: boolean };
        savedSearch: AdvancedLeadCreateResult["savedSearch"];
        areaWatch: AdvancedLeadCreateResult["areaWatch"];
        email: AdvancedLeadCreateResult["email"];
        welcomeEmail: WelcomeEmailStatus;
      }
    | {
        ok: false;
        code: string;
        message: string;
        error?: string;
        matches?: { field: "email" | "phone"; leadId?: string }[];
      };
};

function validation(message: string): MobileLeadHttpResult {
  return {
    status: 400,
    body: {
      ok: false,
      code: "VALIDATION_ERROR",
      message,
      error: message,
    },
  };
}

function agentScope(
  access: MobileWorkspaceAccessOk,
  organizationId: string,
): CrmScopeContext {
  return {
    user: { id: access.userId },
    organizationId,
    organizationIds: [organizationId],
    canSeeTeamLeads: access.role === "OWNER" || access.role === "ADMIN",
    isPlatformAdmin: false,
    workspaceId: access.workspaceId,
    isWorkspaceMember: true,
    isWorkspaceCrmAllowed: true,
    hasAmbiguousWorkspaceMembership: false,
  };
}

function agentCanSeeDuplicate(
  access: MobileWorkspaceAccessOk,
  organizationId: string,
  match: DuplicateMatch,
): boolean {
  return canAccessLeadForMobileCallOutcome(agentScope(access, organizationId), {
    organizationId,
    workspaceId: access.workspaceId,
    assignedAgentId: match.assignedAgentId,
  });
}

export async function handleMobileAdvancedLeadCreate(input: {
  access: MobileWorkspaceAccessOk | MobileWorkspaceAccessErr;
  agentEmail: string | null;
  agentDisabled: boolean;
  body: unknown;
  env?: NodeJS.ProcessEnv;
  resolveOrganizationId: (workspaceId: string) => Promise<string>;
  createLead: LeadCreator;
  sendWelcome: WelcomeSender;
}): Promise<MobileLeadHttpResult> {
  if (!input.access.ok) {
    return {
      status: input.access.status,
      body: {
        ok: false,
        code: input.access.code,
        message: input.access.message,
      },
    };
  }
  const access = input.access;

  if (input.agentDisabled) {
    return {
      status: 403,
      body: {
        ok: false,
        code: "WORKSPACE_FORBIDDEN",
        message: "Inactive or unauthorized workspace membership",
      },
    };
  }

  if (input.body && typeof input.body === "object" && !Array.isArray(input.body)) {
    const spoof = detectClientWorkspaceOverride(
      input.body as Record<string, unknown>,
    );
    if (spoof) {
      return validation("Do not send workspace or tenant fields.");
    }
  }

  if (!advancedLeadV2EnabledForAgent(input.agentEmail, input.env)) {
    return {
      status: 404,
      body: { ok: false, code: "NOT_FOUND", message: "Not found." },
    };
  }

  const parsed = parseAdvancedLeadRequest(input.body);
  if (!parsed.ok) return validation(parsed.message);

  let organizationId: string;
  try {
    organizationId = await input.resolveOrganizationId(access.workspaceId);
  } catch (error) {
    if (error instanceof PublicLeadRoutingError) {
      const status = httpStatusForPublicLeadRoutingError(error);
      const message =
        status === 503
          ? "Lead desk is not configured."
          : "Workspace required.";
      return {
        status,
        body: { ok: false, code: "WORKSPACE_FORBIDDEN", message, error: message },
      };
    }
    throw error;
  }

  try {
    const result = await input.createLead({
      workspaceId: access.workspaceId,
      organizationId,
      agentId: access.userId,
      request: parsed.value,
    });
    let welcomeEmail: WelcomeEmailStatus = "skipped";
    if (parsed.value.email && result.customerId) {
      try {
        welcomeEmail = await input.sendWelcome({
          requested: parsed.value.sendWelcomeEmail === true,
          email: parsed.value.email,
          name: parsed.value.name,
          attestationConfirmed: parsed.value.attestation.confirmed,
          profiles: result.profiles,
          workspaceId: access.workspaceId,
          leadId: result.leadId,
          customerId: result.customerId,
          agentId: access.userId,
          organizationId,
        });
      } catch {
        welcomeEmail = "failed";
      }
    }
    return {
      status: 200,
      body: {
        ok: true,
        message: MOBILE_LEAD_CREATED_MESSAGE,
        ...result,
        welcomeEmail,
      },
    };
  } catch (error) {
    if (isInvalidContactPhoneError(error)) {
      return validation(error.message);
    }
    if (isLeadAlreadyExistsError(error)) {
      const matches = visibleDuplicateMatches(error.matches, (match) =>
        agentCanSeeDuplicate(access, organizationId, match),
      );
      return { status: 409, body: duplicateResponse(matches) };
    }
    if (isAmbiguousLeadIdentityError(error)) {
      return {
        status: 409,
        body: {
          ok: false,
          code: "LEAD_ALREADY_EXISTS",
          message: error.message,
          error: error.message,
        },
      };
    }
    throw error;
  }
}
