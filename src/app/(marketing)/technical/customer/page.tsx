import { prisma } from "@/lib/prisma";
import { buildSyntheticRequestFromHeaders } from "@/lib/tenancy/auth-origin";
import { resolveTechnicalSupportSession } from "@/lib/technical-support/session";

export const dynamic = "force-dynamic";

export default async function TechnicalCustomerDashboardPage() {
  const request = await buildSyntheticRequestFromHeaders();
  const support = request
    ? await resolveTechnicalSupportSession(request)
    : null;
  if (!support) {
    return (
      <div className="mx-auto max-w-2xl px-4 py-10">
        <h1 className="font-display text-2xl">Customer dashboard</h1>
        <p className="mt-2 text-sm text-ink/70">
          A valid technical support session is required.
        </p>
      </div>
    );
  }

  const access = await prisma.technicalWorkspaceAccess.findUnique({
    where: { workspaceId: support.workspaceId },
    select: { testConsumerUserId: true },
  });
  if (!access?.testConsumerUserId) {
    return (
      <div className="mx-auto max-w-2xl px-4 py-10">
        <h1 className="font-display text-2xl">Customer dashboard</h1>
        <p className="mt-2 text-sm text-ink/70">
          Master Admin has not designated a test customer identity for this
          workspace.
        </p>
      </div>
    );
  }

  const customer = await prisma.user.findFirst({
    where: {
      id: access.testConsumerUserId,
      workspaceId: support.workspaceId,
    },
    select: {
      name: true,
      email: true,
      createdAt: true,
      _count: { select: { savedListings: true, savedSearches: true } },
    },
  });

  return (
    <div className="mx-auto max-w-2xl px-4 py-10">
      <h1 className="font-display text-2xl">Designated test customer</h1>
      <p className="mt-2 text-sm text-ink/70">
        Read-only inspection of the designated test identity for{" "}
        {support.workspaceName}. This does not sign in as the customer.
      </p>
      {customer ? (
        <dl className="mt-6 space-y-3 rounded-2xl border border-line bg-surface p-5 text-sm">
          <div>
            <dt className="text-ink/50">Name</dt>
            <dd>{customer.name ?? "—"}</dd>
          </div>
          <div>
            <dt className="text-ink/50">Email</dt>
            <dd>{customer.email}</dd>
          </div>
          <div>
            <dt className="text-ink/50">Saved listings</dt>
            <dd>{customer._count.savedListings}</dd>
          </div>
          <div>
            <dt className="text-ink/50">Saved searches</dt>
            <dd>{customer._count.savedSearches}</dd>
          </div>
        </dl>
      ) : (
        <p className="mt-6 text-sm">The designated test identity was not found in this workspace.</p>
      )}
    </div>
  );
}
