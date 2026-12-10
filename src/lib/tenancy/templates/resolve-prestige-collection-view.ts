import type { MarketingPresentationBrand } from "@/lib/tenancy/marketing-presentation-brand";
import {
  prestigeWebsiteLogo,
  prestigeWebsitePortrait,
  prestigeWebsitePortraitMobile,
  prestigeWorkspaceContent,
  type PrestigeSuggestedSearch,
} from "@/lib/tenancy/templates/prestige-workspace-content";

export type PrestigeCollectionMember = {
  id: string;
  name: string;
  designation: string | null;
  photoUrl: string | null;
};

/** Presentation values already stored for the workspace. Nothing here is invented. */
export type PrestigeCollectionView = {
  brandName: string;
  logoUrl: string | null;
  /** The rendered logo is this workspace's wide wordmark, so the header can give it room. */
  headerWordmark: boolean;
  agentName: string | null;
  designation: string | null;
  bio: string | null;
  portraitUrl: string | null;
  /** Transparent cutout for this workspace's heroes. Null for every other workspace. */
  portraitMobileUrl: string | null;
  brokerageName: string | null;
  brokeragePhone: string | null;
  brokerageAddress: string | null;
  agentPhone: string | null;
  email: string | null;
  serviceAreas: string[];
  territory: string;
  suggestedSearches: PrestigeSuggestedSearch[];
  members: PrestigeCollectionMember[];
};

export function resolvePrestigeCollectionView(
  brand: MarketingPresentationBrand,
): PrestigeCollectionView {
  const identity = brand.professionalIdentity;
  const agent = brand.agent;
  const roster = brand.teamRoster;
  const savedAreas = (roster?.serviceAreas ?? [])
    .map((area) => area.trim())
    .filter((area) => area.length > 0);
  const preset = prestigeWorkspaceContent(brand.workspaceId);
  const designLogo = prestigeWebsiteLogo(brand.workspaceId, brand.workspaceSlug);
  const serviceAreas = savedAreas.length > 0 ? savedAreas : (preset?.serviceAreas ?? []);
  const territory = savedAreas.length > 0
    ? savedAreas.slice(0, 3).join(", ")
    : (preset?.territory ?? serviceAreas[0] ?? "the communities this team serves");

  return {
    brandName: brand.displayName.trim() || "This brokerage",
    logoUrl: brand.logoUrl,
    headerWordmark: Boolean(designLogo && brand.logoUrl === designLogo),
    agentName: identity.agent.name?.trim() || agent?.name?.trim() || null,
    designation: identity.agent.designation?.trim() || agent?.title?.trim() || null,
    bio: agent?.bio?.trim() || roster?.aboutText?.trim() || null,
    portraitUrl: prestigeWebsitePortrait(brand.workspaceId, brand.workspaceSlug),
    portraitMobileUrl: prestigeWebsitePortraitMobile(brand.workspaceId, brand.workspaceSlug),
    brokerageName:
      identity.brokerage.name?.trim() || agent?.brokerageName?.trim() || null,
    brokeragePhone:
      identity.brokerage.phone?.trim() || agent?.brokeragePhone?.trim() || null,
    brokerageAddress: identity.brokerage.address?.trim() || null,
    agentPhone: identity.agent.cellPhone?.trim() || agent?.phone?.trim() || brand.contact.phone,
    email: agent?.email?.trim() || brand.contact.email,
    serviceAreas,
    territory,
    suggestedSearches: preset?.suggestedSearches ?? [],
    members: (roster?.members ?? []).map((member) => ({
      id: member.id,
      name: member.name,
      designation: member.designation,
      photoUrl: member.photoUrl,
    })),
  };
}
