/**
 * Authoritative inquiry leads: customer-scoped rows of these sources.
 * The same list is used by the leads dashboard batch and the profile
 * engagement loaders. A lead with no consumer account is not grouped
 * into another customer's count.
 */
export const CUSTOMER_INQUIRY_SOURCES = [
  "PROPERTY_INQUIRY",
  "SHOWING_REQUEST",
  "VIRTUAL_VIEWING",
  "HOME_VALUATION",
] as const;

export type CustomerInquirySource = (typeof CUSTOMER_INQUIRY_SOURCES)[number];
