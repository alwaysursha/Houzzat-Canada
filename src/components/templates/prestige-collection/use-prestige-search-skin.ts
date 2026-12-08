"use client";

import { useTemplatePresentation } from "@/components/templates/TemplatePresentationProvider";
import { PRESTIGE_COLLECTION_ONE_TEMPLATE_ID } from "@/lib/tenancy/templates";

/** True only on Prestige Collection marketing pages. Other templates keep the default search chrome. */
export function usePrestigeCollectionSearchSkin(): boolean {
  return useTemplatePresentation().templateId === PRESTIGE_COLLECTION_ONE_TEMPLATE_ID;
}
