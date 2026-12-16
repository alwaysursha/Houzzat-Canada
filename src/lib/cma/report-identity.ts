/**
 * CMA report identity from the preparing agent and that workspace's records.
 * A missing photograph stays blank. Another agent's portrait is not substituted.
 */
import {
  resolvePersonalAgentPhoto,
  verifiedActiveMembership,
  type MembershipRowForPhoto,
} from "@/lib/tenancy/agent-photo";

function firstNonEmpty(
  ...values: Array<string | null | undefined>
): string | null {
  for (const value of values) {
    const trimmed = value?.trim();
    if (trimmed) return trimmed;
  }
  return null;
}

export function cmaReportAgentIdentity(input: {
  workspaceId: string;
  userId: string;
  name: string | null;
  email: string | null;
  userPhone: string | null;
  userImage: string | null;
  profilePhone: string | null;
  profileDesignation: string | null;
  membership: MembershipRowForPhoto | null;
  professionalDesignation: string | null;
  professionalCellPhone: string | null;
  brokerageRegisteredName: string | null;
  brokerageAffiliation: string | null;
}): {
  name: string | null;
  email: string | null;
  phone: string | null;
  designation: string | null;
  photoUrl: string | null;
  brokerageName: string | null;
} {
  const membership = verifiedActiveMembership(input.membership, {
    workspaceId: input.workspaceId,
    userId: input.userId,
  });
  return {
    name: firstNonEmpty(input.name),
    email: firstNonEmpty(input.email),
    phone: firstNonEmpty(
      input.userPhone,
      input.profilePhone,
      input.professionalCellPhone,
    ),
    designation: firstNonEmpty(
      input.profileDesignation,
      input.professionalDesignation,
    ),
    photoUrl: resolvePersonalAgentPhoto({
      workspaceId: input.workspaceId,
      userId: input.userId,
      userImage: input.userImage,
      membership,
    }),
    brokerageName: firstNonEmpty(
      input.brokerageRegisteredName,
      input.brokerageAffiliation,
    ),
  };
}
