/**
 * Stage 6.11B / 6.11D — public agent identity for Agent Signature (no invented data).
 * Prefers WorkspaceProfessionalIdentity for name/designation/cell/brokerage.
 * Portrait: User.image of Workspace.primaryAgentId when ACTIVE (Phase 3A),
 * else legacy branding only when there is no trusted personal channel.
 * Bio / markets / email may still come from primary agent profile when present.
 */
import { cache } from "react";
import type { PrismaClient } from "@prisma/client";
import { prisma as defaultPrisma } from "@/lib/prisma";
import {
  resolvePersonalAgentPhoto,
  resolvePublicPrimaryAgentPhoto,
  verifiedActiveMembership,
} from "@/lib/tenancy/agent-photo";

export type PublicAgentIdentity = {
  name: string | null;
  /** Professional title / designation — only when available (never invented). */
  title: string | null;
  photoUrl: string | null;
  /**
   * Confirmed circular headshot (User.image). Circular contact surfaces
   * prefer this over the separate website portrait in photoUrl.
   */
  headshotUrl: string | null;
  bio: string | null;
  brokerageName: string | null;
  /** Workspace branding asset — never invented. */
  brokerageLogoUrl: string | null;
  /** Workspace professional identity brokerage phone — never invented. */
  brokeragePhone: string | null;
  phone: string | null;
  email: string | null;
  markets: string[];
};

function firstNonEmpty(
  ...values: Array<string | null | undefined>
): string | null {
  for (const value of values) {
    const trimmed = value?.trim();
    if (trimmed) return trimmed;
  }
  return null;
}

function emptyPublicAgentIdentity(): PublicAgentIdentity {
  return {
    name: null,
    title: null,
    photoUrl: null,
    headshotUrl: null,
    bio: null,
    brokerageName: null,
    brokerageLogoUrl: null,
    brokeragePhone: null,
    phone: null,
    email: null,
    markets: [],
  };
}

/**
 * Resolve the workspace primary/public agent for presentation.
 * This is not the customer's assigned lead agent.
 * Missing fields stay null — templates must omit gracefully.
 *
 * React.cache dedupes a second call in the same server request (marketing
 * layout already resolves this for non-default templates).
 */
export const resolvePublicAgentIdentity = cache(async function resolvePublicAgentIdentity(
  workspaceId: string,
  prisma: PrismaClient = defaultPrisma,
): Promise<PublicAgentIdentity> {
  if (!workspaceId.trim()) return emptyPublicAgentIdentity();

  const workspace = await prisma.workspace.findUnique({
    where: { id: workspaceId },
    select: {
      brokerageAffiliation: true,
      primaryAgentId: true,
      professionalIdentity: {
        select: {
          agentRegisteredName: true,
          agentDesignation: true,
          agentCellPhone: true,
          brokerageRegisteredName: true,
          brokeragePhone: true,
        },
      },
      branding: {
        select: {
          displayName: true,
          contactEmail: true,
          agentProfilePhotoUrl: true,
          brokerageLogoUrl: true,
        },
      },
      primaryAgent: {
        select: {
          id: true,
          name: true,
          email: true,
          phone: true,
          image: true,
          agentProfile: {
            select: {
              bio: true,
              phone: true,
              markets: true,
              active: true,
              designation: true,
              firstName: true,
              lastName: true,
            },
          },
        },
      },
    },
  });

  if (!workspace) return emptyPublicAgentIdentity();

  const primaryAgentId = workspace.primaryAgentId?.trim() || null;
  const agent = workspace.primaryAgent;
  const profile =
    agent?.agentProfile?.active === false ? null : agent?.agentProfile;
  const professional = workspace.professionalIdentity;
  const profileName = [profile?.firstName, profile?.lastName]
    .map((part) => part?.trim() || "")
    .filter(Boolean)
    .join(" ");

  let primaryMembership = null;
  if (primaryAgentId) {
    const memberRow = await prisma.workspaceMember.findFirst({
      where: {
        workspaceId,
        userId: primaryAgentId,
        status: "ACTIVE",
      },
      select: {
        workspaceId: true,
        userId: true,
        status: true,
      },
    });
    primaryMembership = verifiedActiveMembership(memberRow, {
      workspaceId,
      userId: primaryAgentId,
    });
  }

  const photoUrl = resolvePublicPrimaryAgentPhoto({
    workspaceId,
    primaryAgentId,
    primaryUserImage: agent?.image ?? null,
    primaryMembership,
    brandingAgentProfilePhotoUrl:
      workspace.branding?.agentProfilePhotoUrl ?? null,
  });
  const headshotUrl = resolvePersonalAgentPhoto({
    workspaceId,
    userId: agent?.id ?? "",
    userImage: agent?.image ?? null,
    membership: primaryMembership,
  });

  return {
    // User.name is canonical. Workspace registered name fills a blank only.
    name: firstNonEmpty(
      agent?.name,
      profileName,
      professional?.agentRegisteredName,
      workspace.branding?.displayName,
    ),
    title: firstNonEmpty(
      profile?.designation,
      professional?.agentDesignation,
    ),
    photoUrl,
    headshotUrl,
    bio: firstNonEmpty(profile?.bio),
    brokerageName: firstNonEmpty(
      professional?.brokerageRegisteredName,
      workspace.brokerageAffiliation,
    ),
    brokerageLogoUrl: firstNonEmpty(workspace.branding?.brokerageLogoUrl),
    brokeragePhone: firstNonEmpty(professional?.brokeragePhone),
    // Canonical User.phone first; professional identity is website copy/fallback.
    // never branding.contactPhone (business phone).
    phone: firstNonEmpty(
      agent?.phone,
      profile?.phone,
      professional?.agentCellPhone,
    ),
    email: firstNonEmpty(agent?.email, workspace.branding?.contactEmail),
    markets: profile?.markets ?? [],
  };
});
