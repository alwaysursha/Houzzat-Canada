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
  },
};

export function prestigeWorkspaceContent(workspaceId: string): PrestigeWorkspaceContent | null {
  return BY_WORKSPACE_ID[workspaceId] ?? null;
}
