/**
 * Operator content for one Prestige workspace. Other workspaces receive none of it.
 * Profile service areas, when saved, replace the territory list below.
 */
export type PrestigeSuggestedSearch = {
  label: string;
  href: string;
};

export type PrestigeWorkspaceContent = {
  territory: string;
  serviceAreas: string[];
  suggestedSearches: PrestigeSuggestedSearch[];
  /** Website design asset. Independent of the agent profile photograph. */
  marketingPortraitUrl?: string | null;
  /** Transparent cutout for this workspace's desktop and mobile heroes. */
  marketingPortraitMobileUrl?: string | null;
  /** Full wordmark. Independent of the Prestige default and of other workspaces. */
  marketingLogoUrl?: string | null;
  /** Compact mark for favicon-sized slots. The full wordmark is not scaled into these. */
  marketingMarkUrl?: string | null;
  /** Slug that may receive these design assets. Any other slug receives none. */
  marketingPortraitSlug?: string;
};

const BY_WORKSPACE_ID: Record<string, PrestigeWorkspaceContent> = {
  cmxdlx461000g08l2imwnqd8p: {
    territory: "Toronto & the GTA",
    serviceAreas: [
      "Toronto",
      "Etobicoke",
      "Mississauga",
      "Brampton",
      "Vaughan",
      "Oakville",
      "Richmond Hill",
      "Markham",
      "Downtown Toronto",
    ],
    suggestedSearches: [
      {
        label: "Detached homes in Brampton",
        href: "/search?transactionType=SALE&cities=Brampton&propertyTypes=DETACHED",
      },
      {
        label: "Condos in Mississauga",
        href: "/search?transactionType=SALE&cities=Mississauga&propertyTypes=CONDO_APT",
      },
      {
        label: "3 bedroom townhouses in Oakville",
        href: "/search?transactionType=SALE&cities=Oakville&propertyTypes=TOWNHOUSE,CONDO_TOWNHOUSE&minBeds=3",
      },
    ],
    marketingPortraitUrl: "/tenant-website/vanita-bassi/portrait.png",
    marketingPortraitMobileUrl: "/tenant-website/vanita-bassi/portrait-mobile.png",
    marketingLogoUrl: "/tenant-website/vanita-bassi/logo.png",
    marketingMarkUrl: "/tenant-website/vanita-bassi/mark.svg",
    marketingPortraitSlug: "vanita-bassi",
  },
  cmxgbu7x1002q08jqdvkcdh2q: {
    territory: "Toronto & the GTA",
    serviceAreas: [
      "Mississauga",
      "Toronto",
      "Etobicoke",
      "Brampton",
      "Oakville",
      "Vaughan",
      "Milton",
      "Downtown Toronto",
    ],
    suggestedSearches: [
      {
        label: "Homes in Mississauga",
        href: "/search?transactionType=SALE&cities=Mississauga",
      },
      {
        label: "Condos in Mississauga",
        href: "/search?transactionType=SALE&cities=Mississauga&propertyTypes=CONDO_APT",
      },
      {
        label: "Homes in Toronto",
        href: "/search?transactionType=SALE&cities=Toronto",
      },
    ],
    marketingPortraitUrl: "/tenant-website/ahsan-wali/portrait.png",
    marketingPortraitMobileUrl: "/tenant-website/ahsan-wali/portrait-mobile.png",
    marketingLogoUrl: "/tenant-website/ahsan-wali/logo.png",
    marketingMarkUrl: "/tenant-website/ahsan-wali/mark.svg",
    marketingPortraitSlug: "ahsan-wali",
  },
};

export function prestigeWorkspaceContent(workspaceId: string): PrestigeWorkspaceContent | null {
  return BY_WORKSPACE_ID[workspaceId] ?? null;
}

function prestigeDesign(workspaceId: string, workspaceSlug: string): PrestigeWorkspaceContent | null {
  const content = BY_WORKSPACE_ID[workspaceId];
  if (!content || content.marketingPortraitSlug !== workspaceSlug) return null;
  return content;
}

/** Marketing portrait for one workspace. A profile photograph never fills this slot. */
export function prestigeWebsitePortrait(workspaceId: string, workspaceSlug: string): string | null {
  return prestigeDesign(workspaceId, workspaceSlug)?.marketingPortraitUrl?.trim() || null;
}

/** Transparent hero cutout. Other workspaces do not receive it. */
export function prestigeWebsitePortraitMobile(workspaceId: string, workspaceSlug: string): string | null {
  return prestigeDesign(workspaceId, workspaceSlug)?.marketingPortraitMobileUrl?.trim() || null;
}

/** Approved wordmark for one workspace. Other workspaces keep their own logo. */
export function prestigeWebsiteLogo(workspaceId: string, workspaceSlug: string): string | null {
  return prestigeDesign(workspaceId, workspaceSlug)?.marketingLogoUrl?.trim() || null;
}

/** Compact mark. Favicon and other tiny slots use this instead of the wordmark. */
export function prestigeWebsiteMark(workspaceId: string, workspaceSlug: string): string | null {
  return prestigeDesign(workspaceId, workspaceSlug)?.marketingMarkUrl?.trim() || null;
}

/** True only for the workspace that owns the approved website wordmark. */
export function prestigeHasWebsiteWordmark(workspaceSlug: string): boolean {
  for (const content of Object.values(BY_WORKSPACE_ID)) {
    if (content.marketingPortraitSlug === workspaceSlug && content.marketingLogoUrl?.trim()) {
      return true;
    }
  }
  return false;
}
