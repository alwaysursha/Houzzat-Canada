export type MarketingTemplateVars = {
  firstName: string;
  agentName: string;
  businessName: string;
  websiteUrl: string;
};

export function firstNameFromLead(input: {
  customerName?: string | null;
  prospectName?: string | null;
}): string {
  const raw = input.customerName?.trim() || input.prospectName?.trim() || "";
  return raw.split(/\s+/)[0] || "there";
}

export function renderMarketingTemplate(
  template: string,
  vars: MarketingTemplateVars,
): string {
  return template
    .replaceAll("{{firstName}}", vars.firstName)
    .replaceAll("{{agentName}}", vars.agentName)
    .replaceAll("{{businessName}}", vars.businessName)
    .replaceAll("{{websiteUrl}}", vars.websiteUrl);
}
