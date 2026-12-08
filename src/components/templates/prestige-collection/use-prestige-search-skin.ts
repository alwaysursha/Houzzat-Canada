"use client";

import { useTenantBrand } from "@/components/tenancy/TenantBrandProvider";
import { useTemplatePresentation } from "@/components/templates/TemplatePresentationProvider";
import { isPrestigeCollectionOneTemplateId, PRESTIGE_COLLECTION_ONE_TEMPLATE_ID } from "@/lib/tenancy/templates";

/** True when the current tenant site uses Prestige Collection. */
export function usePrestigeCollectionSkin(): boolean {
  const brand = useTenantBrand();
  return Boolean(brand && isPrestigeCollectionOneTemplateId(brand.templateId));
}

/** True only on Prestige Collection marketing pages. Other templates keep the default search chrome. */
export function usePrestigeCollectionSearchSkin(): boolean {
  return useTemplatePresentation().templateId === PRESTIGE_COLLECTION_ONE_TEMPLATE_ID;
}
