import { readPlatformJsonBody } from "@/lib/platform/api/body";
import { runPlatformRouteWithOperator } from "@/lib/platform/api/route";
import { prepareWorkspaceBeforePayment } from "@/lib/platform/onboarding/manual-tenant";
import {
  COMPLIMENTARY_WORKSPACE_AUTHORIZATION,
  provisionComplimentaryWorkspace,
} from "@/lib/platform/provisioning/complimentary";
import { prisma } from "@/lib/prisma";

export const runtime = "nodejs";

/** MASTER_ADMIN — provision one complimentary ACTIVE workspace. Does not send email. */
export async function POST(request: Request) {
  return runPlatformRouteWithOperator(async (operator) => {
    const body = await readPlatformJsonBody<{
      authorization?: unknown;
      slug?: unknown;
      displayName?: unknown;
      ownerName?: unknown;
      ownerEmail?: unknown;
      ownerPhone?: unknown;
      brokerageName?: unknown;
      brokeragePhone?: unknown;
      planCode?: unknown;
      themeId?: unknown;
      prepareBeforePayment?: unknown;
      prospectId?: unknown;
      offerId?: unknown;
    }>(request);

    const shared = {
      prisma,
      operatorId: operator.operatorId,
      authorization: typeof body.authorization === "string" ? body.authorization : "",
      slug: typeof body.slug === "string" ? body.slug : "",
      displayName: typeof body.displayName === "string" ? body.displayName : "",
      ownerName: typeof body.ownerName === "string" ? body.ownerName : "",
      ownerEmail: typeof body.ownerEmail === "string" ? body.ownerEmail : "",
      ownerPhone: typeof body.ownerPhone === "string" ? body.ownerPhone : "",
      brokerageName: typeof body.brokerageName === "string" ? body.brokerageName : "",
      brokeragePhone: typeof body.brokeragePhone === "string" ? body.brokeragePhone : "",
      planCode: typeof body.planCode === "string" ? body.planCode : "",
    };

    if (body.prepareBeforePayment === true) {
      const prepared = await prepareWorkspaceBeforePayment({
        ...shared,
        authorization: COMPLIMENTARY_WORKSPACE_AUTHORIZATION,
        prospectId: typeof body.prospectId === "string" ? body.prospectId : null,
        offerId: typeof body.offerId === "string" ? body.offerId : null,
      });
      return { action: "prepare_workspace_before_payment" as const, ...prepared };
    }

    const result = await provisionComplimentaryWorkspace({
      ...shared,
      themeId: typeof body.themeId === "string" ? body.themeId : null,
    });

    return { action: "provision_complimentary_workspace" as const, ...result };
  });
}
