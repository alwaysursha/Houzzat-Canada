import { NextResponse } from "next/server";
import { writeTechnicalAuditEvent } from "@/lib/technical-support/audit";
import {
  classifyTechnicalMutation,
  grantAllowsAction,
} from "@/lib/technical-support/policy";
import {
  resolveTechnicalSupportSession,
  type TechnicalSupportSessionContext,
} from "@/lib/technical-support/session";

export class TechnicalSupportDeniedError extends Error {
  readonly status = 403;
  readonly code = "TECHNICAL_SUPPORT_DENIED";
  constructor(message = "Technical support session cannot perform this action") {
    super(message);
    this.name = "TechnicalSupportDeniedError";
  }
}

export async function enforceTechnicalSupportRequest(
  request: Request,
): Promise<TechnicalSupportSessionContext | null> {
  const support = await resolveTechnicalSupportSession(request);
  if (!support) return null;

  const url = new URL(request.url);
  const decision = classifyTechnicalMutation({
    method: request.method,
    pathname: url.pathname,
  });

  if (decision.kind === "deny") {
    await writeTechnicalAuditEvent({
      staffId: support.staffId,
      sessionId: support.sessionId,
      workspaceId: support.workspaceId,
      hostname: support.hostname,
      action: "denied",
      summary: "Technical support request denied",
      metadata: { path: url.pathname, method: request.method, reason: decision.reason },
    });
    throw new TechnicalSupportDeniedError();
  }

  if (decision.kind === "read") {
    return support;
  }

  if (decision.kind === "grant" && grantAllowsAction({
    grants: support.grants,
    action: decision.action,
  })) {
    await writeTechnicalAuditEvent({
      staffId: support.staffId,
      sessionId: support.sessionId,
      workspaceId: support.workspaceId,
      hostname: support.hostname,
      action: "mutation_allowed",
      summary: `Elevated action ${decision.action}`,
      metadata: { action: decision.action, path: url.pathname },
    });
    return support;
  }

  await writeTechnicalAuditEvent({
    staffId: support.staffId,
    sessionId: support.sessionId,
    workspaceId: support.workspaceId,
    hostname: support.hostname,
    action: "mutation_denied",
    summary: "Read-only technical session denied a mutation",
    metadata: {
      path: url.pathname,
      method: request.method,
      reason: "NO_GRANT",
    },
  });
  throw new TechnicalSupportDeniedError();
}

export function technicalSupportDeniedResponse(error: unknown) {
  if (error instanceof TechnicalSupportDeniedError) {
    return NextResponse.json(
      { error: error.message, code: error.code },
      { status: error.status },
    );
  }
  return null;
}
