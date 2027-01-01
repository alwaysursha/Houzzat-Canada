import { prisma } from "@/lib/prisma";
import { resolveCanonicalPublicOrigin } from "@/lib/tenancy/canonical-public-origin";
import { staffCanAccessWorkspace } from "@/lib/technical-support/session";

export async function listTechnicalStaffWorkspaces(staffId: string) {
  const staff = await prisma.technicalStaff.findUnique({
    where: { id: staffId },
    include: { workspaces: { select: { workspaceId: true } } },
  });
  if (!staff || staff.status !== "ACTIVE") return [];

  const workspaces = await prisma.workspace.findMany({
    where: {
      status: { in: ["ACTIVE", "TRIAL"] },
      ...(staff.accessScope === "SELECTED"
        ? { id: { in: staff.workspaces.map((row) => row.workspaceId) } }
        : {}),
    },
    select: {
      id: true,
      name: true,
      slug: true,
      status: true,
      branding: {
        select: { displayName: true, logoUrl: true, primaryColor: true },
      },
      domains: {
        where: { status: "ACTIVE" },
        select: { hostname: true, role: true, kind: true },
      },
      technicalWorkspaceAccess: {
        select: { disabled: true, testConsumerUserId: true },
      },
    },
    orderBy: { name: "asc" },
  });

  const visible = [];
  for (const workspace of workspaces) {
    if (!(await staffCanAccessWorkspace(staffId, workspace.id))) continue;
    const origin = await resolveCanonicalPublicOrigin(
      workspace.id,
      workspace.domains.find((domain) => domain.role === "PRIMARY")?.hostname ??
        `${workspace.slug}.houzzatpro.com`,
    );
    const hostname = new URL(origin).hostname;
    visible.push({
      id: workspace.id,
      name: workspace.branding?.displayName || workspace.name,
      slug: workspace.slug,
      status: workspace.status,
      hostname,
      origin,
      logoUrl: workspace.branding?.logoUrl ?? null,
      primaryColor: workspace.branding?.primaryColor ?? null,
      testConsumerConfigured: Boolean(
        workspace.technicalWorkspaceAccess?.testConsumerUserId,
      ),
    });
  }
  return visible;
}
