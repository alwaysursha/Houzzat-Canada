import { PlatformApiError } from "@/lib/platform/api/handler";
import { runPlatformRouteWithOperator } from "@/lib/platform/api/route";
import {
  createTechnicalStaffAccount,
  grantTechnicalPermission,
  listTechnicalStaffDirectory,
  revokeTechnicalPermission,
  revokeTechnicalSession,
  resetTechnicalStaffMfa,
  setTechnicalGlobalDisabled,
  setTechnicalStaffAccess,
  setTechnicalStaffDisabled,
  setTechnicalWorkspaceDisabled,
} from "@/lib/technical-support/admin";
import { TechnicalAccessAdminError } from "@/lib/technical-support/access";

export const runtime = "nodejs";

export async function GET() {
  return runPlatformRouteWithOperator(() => listTechnicalStaffDirectory());
}

export async function POST(request: Request) {
  return runPlatformRouteWithOperator(async (operator) => {
    const body = (await request.json().catch(() => null)) as Record<
      string,
      unknown
    > | null;
    const action = typeof body?.action === "string" ? body.action : "";
    switch (action) {
      case "create_staff": {
        const email = String(body?.email ?? "");
        const name = String(body?.name ?? "");
        const password = String(body?.password ?? "");
        if (!email || password.length < 12) {
          throw new PlatformApiError(
            "Email and a password of at least 12 characters are required",
            400,
            "INVALID_STAFF",
          );
        }
        try {
          return await createTechnicalStaffAccount({
            email,
            name,
            password,
            operatorId: operator.operatorId,
          });
        } catch (error) {
          throw new PlatformApiError(
            error instanceof Error ? error.message : "Unable to create staff",
            400,
            "STAFF_CREATE_FAILED",
          );
        }
      }
      case "disable_staff":
        return setTechnicalStaffDisabled({
          staffId: String(body?.staffId ?? ""),
          disabled: Boolean(body?.disabled),
          operatorId: operator.operatorId,
        });
      case "reset_mfa":
        try {
          return await resetTechnicalStaffMfa({
            staffId: String(body?.staffId ?? ""),
            confirmReset: body?.confirmReset === true,
            operatorId: operator.operatorId,
          });
        } catch (error) {
          if (error instanceof TechnicalAccessAdminError) {
            throw new PlatformApiError(error.message, error.status, error.code);
          }
          throw error;
        }
      case "set_access":
        try {
          await setTechnicalStaffAccess({
            staffId: String(body?.staffId ?? ""),
            accessScope: body?.accessScope,
            workspaceIds: body?.workspaceIds,
            confirmBroadAccess: body?.confirmBroadAccess === true,
            operatorId: operator.operatorId,
          });
        } catch (error) {
          if (error instanceof TechnicalAccessAdminError) {
            throw new PlatformApiError(error.message, error.status, error.code);
          }
          throw error;
        }
        return { ok: true };
      case "grant":
        return grantTechnicalPermission({
          staffId: String(body?.staffId ?? ""),
          workspaceId: String(body?.workspaceId ?? ""),
          action: String(body?.grantAction ?? ""),
          reason: String(body?.reason ?? ""),
          operatorId: operator.operatorId,
        });
      case "revoke_grant":
        await revokeTechnicalPermission({
          grantId: String(body?.grantId ?? ""),
          operatorId: operator.operatorId,
        });
        return { ok: true };
      case "revoke_session":
        await revokeTechnicalSession({
          sessionId: String(body?.sessionId ?? ""),
          operatorId: operator.operatorId,
        });
        return { ok: true };
      case "set_global_disabled":
        await setTechnicalGlobalDisabled({
          disabled: Boolean(body?.disabled),
          operatorId: operator.operatorId,
        });
        return { ok: true };
      case "set_workspace_disabled":
        await setTechnicalWorkspaceDisabled({
          workspaceId: String(body?.workspaceId ?? ""),
          disabled: Boolean(body?.disabled),
          testConsumerUserId:
            body?.testConsumerUserId === undefined
              ? undefined
              : body.testConsumerUserId
                ? String(body.testConsumerUserId)
                : null,
        });
        return { ok: true };
      default:
        throw new PlatformApiError(
          "Unsupported technical access action",
          400,
          "UNSUPPORTED_ACTION",
        );
    }
  });
}
