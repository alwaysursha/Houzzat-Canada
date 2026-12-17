import { PlatformApiError } from "@/lib/platform/api/handler";
import { runPlatformRouteWithOperator } from "@/lib/platform/api/route";
import { signDemoPreviewHandoff } from "@/lib/listings/demo/preview-handoff";
import { previewSigningSecret } from "@/lib/tenancy/owner-template-preview";
import { prisma } from "@/lib/prisma";

export const runtime = "nodejs";

type RouteContext = { params: Promise<{ workspaceId: string }> };

export async function POST(_request: Request, context: RouteContext) {
  const { workspaceId } = await context.params;
  return runPlatformRouteWithOperator(async () => {
    const domain = await prisma.workspaceDomain.findFirst({
      where: { workspaceId, status: "ACTIVE", role: "PRIMARY" },
      select: { hostname: true },
    });
    if (!domain) {
      throw new PlatformApiError(
        "This workspace has no active primary website.",
        409,
        "NO_PUBLIC_HOSTNAME",
      );
    }
    const token = signDemoPreviewHandoff({
      workspaceId,
      secret: previewSigningSecret(),
    });
    return {
      url: `https://${domain.hostname}/api/demo-preview/enter?token=${encodeURIComponent(token)}`,
    };
  });
}
