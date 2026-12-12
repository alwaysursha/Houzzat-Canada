/**
 * Shared body for desktop CRM and the Android agent app.
 * Workspace is never accepted from the client.
 */

import { z } from "zod";

export const LEAD_CONTACT_ATTESTATION =
  "I confirm I have documented the applicable permission or lawful basis to contact this lead.";

const price = z.number().int().min(0).max(100_000_000).nullable().optional();
const count = z.number().int().min(0).max(20).nullable().optional();

export const advancedLeadRequestSchema = z
  .object({
    name: z.string().trim().min(1, "Enter a first name.").max(120),
    email: z
      .string()
      .trim()
      .max(200)
      .optional()
      .transform((value) => {
        const trimmed = value?.trim() ?? "";
        return trimmed.length ? trimmed : undefined;
      })
      .pipe(z.string().email("Enter a valid email address.").optional()),
    phone: z.string().trim().max(40).optional(),
    notes: z.string().trim().max(2000).optional(),
    manualSource: z
      .enum([
        "Manual Entry",
        "Referral",
        "Door Knocking",
        "Open House",
        "Cold Calling",
        "Social Media",
        "Personal Contact",
        "Other",
      ])
      .optional(),
    sendWelcomeEmail: z.boolean().optional(),
    attestation: z.object({
      confirmed: z.literal(true),
      statement: z.literal(LEAD_CONTACT_ATTESTATION),
    }),
    profiles: z
      .object({
        buyer: z.boolean(),
        seller: z.boolean(),
      })
      .optional(),
    buyerSearch: z
      .object({
        cities: z.array(z.string().trim().min(1).max(80)).max(8).optional(),
        communities: z.array(z.string().trim().min(1).max(80)).max(8).optional(),
        propertyTypes: z.array(z.string().trim().min(1).max(40)).max(8).optional(),
        minPrice: price,
        maxPrice: price,
        minBeds: count,
        minBaths: count,
        transactionType: z.enum(["SALE", "LEASE"]).nullable().optional(),
        alerts: z.boolean().optional(),
      })
      .optional(),
    sellerProperty: z
      .object({
        address: z.string().trim().min(1).max(200),
        weeklyReports: z.boolean().optional(),
      })
      .optional(),
    consent: z
      .object({
        basis: z.enum(["express", "implied"]),
        method: z.enum(["verbal", "written", "electronic"]).optional(),
        obtainedAt: z.string().trim().max(40).optional(),
        scope: z.array(z.enum(["buyer_digest", "seller_report"])).max(2).optional(),
        authorizedChannels: z.array(z.enum(["email"])).max(1).optional(),
        evidenceRef: z.string().trim().max(200).optional(),
        expressObtainedBy: z.string().trim().max(120).optional(),
        disclosuresConfirmed: z.boolean().optional(),
        impliedRelationship: z
          .enum([
            "existing_business",
            "existing_non_business",
            "inquiry",
            "business_card",
          ])
          .optional(),
        effectiveFrom: z.string().trim().max(40).optional(),
        expiresAt: z.string().trim().max(40).optional(),
      })
      .optional(),
  })
  .superRefine((value, ctx) => {
    const buyer = value.profiles?.buyer ?? true;
    const seller = value.profiles?.seller ?? false;
    if (!buyer && !seller) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["profiles"],
        message: "Select a buyer profile, a seller profile, or both.",
      });
    }
    const email = value.email?.trim();
    const phone = value.phone?.trim();
    if (!email && !phone) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["email"],
        message: "Enter a valid email address or phone number.",
      });
    }
    const min = value.buyerSearch?.minPrice;
    const max = value.buyerSearch?.maxPrice;
    if (min != null && max != null && min > max) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["buyerSearch", "maxPrice"],
        message: "Maximum price must be at least the minimum price.",
      });
    }
  });

export type AdvancedLeadRequest = z.infer<typeof advancedLeadRequestSchema>;

export type AdvancedLeadParse =
  | { ok: true; value: AdvancedLeadRequest }
  | { ok: false; status: 400; message: string };

export function parseAdvancedLeadRequest(input: unknown): AdvancedLeadParse {
  const parsed = advancedLeadRequestSchema.safeParse(input);
  if (parsed.success) return { ok: true, value: parsed.data };
  const attestation = parsed.error.issues.some(
    (issue) => issue.path[0] === "attestation",
  );
  if (attestation) {
    return {
      ok: false,
      status: 400,
      message:
        "Confirm that you have documented permission to contact this lead.",
    };
  }
  const profiles = parsed.error.issues.find(
    (issue) => issue.path[0] === "profiles",
  );
  if (profiles?.message) {
    return { ok: false, status: 400, message: profiles.message };
  }
  const priceIssue = parsed.error.issues.find(
    (issue) => issue.path[0] === "buyerSearch",
  );
  if (priceIssue?.message && priceIssue.path.includes("maxPrice")) {
    return { ok: false, status: 400, message: priceIssue.message };
  }
  const contact = parsed.error.issues.find(
    (issue) => issue.path[0] === "email" || issue.path[0] === "phone" || issue.path[0] === "name",
  );
  if (contact?.message) {
    return { ok: false, status: 400, message: contact.message };
  }
  return {
    ok: false,
    status: 400,
    message: "Enter a name and at least one valid email address or phone number.",
  };
}

export function selectedProfiles(request: AdvancedLeadRequest): {
  buyer: boolean;
  seller: boolean;
} {
  return {
    buyer: request.profiles?.buyer ?? true,
    seller: request.profiles?.seller ?? false,
  };
}

export function buyerCriteriaPresent(
  search: AdvancedLeadRequest["buyerSearch"],
): boolean {
  if (!search) return false;
  const lists = [search.cities, search.communities, search.propertyTypes];
  if (lists.some((list) => list?.some((item) => item.trim().length > 0))) {
    return true;
  }
  return (
    search.minPrice != null ||
    search.maxPrice != null ||
    search.minBeds != null ||
    search.minBaths != null
  );
}
