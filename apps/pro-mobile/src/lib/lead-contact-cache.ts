/**
 * Workspace-scoped phone and listing-address lookups.
 * Uses GET /leads/:id and GET /properties/:mls. Nothing is cached across workspaces.
 */

import { mobileApiClient } from "../api/client";
import { unwrapPropertyDetail } from "./property-response";
import { phonesFromLeadsPayload } from "./launchpad-desk";
import type {
  LeadIntent,
  LeadSource,
  LeadStatus,
  MobileLeadSummary,
} from "../types/lead";

const phones = new Map<string, string | null>();
const summaries = new Map<string, MobileLeadSummary | null>();
const addresses = new Map<string, string | null>();
const inflightLeads = new Map<string, Promise<MobileLeadSummary | null>>();

const LEAD_SOURCES = new Set<string>([
  "PROPERTY_INQUIRY",
  "SHOWING_REQUEST",
  "VIRTUAL_VIEWING",
  "HOME_VALUATION",
  "BUYER_SESSION",
  "SAVED_SEARCH",
  "LANDING_PAGE",
  "OPEN_HOUSE",
  "PAID_AD",
  "AFFORDABILITY",
  "SELLER_READINESS",
  "SIGNUP",
  "OTHER",
]);

function phoneKey(workspaceId: string, leadId: string): string {
  return `${workspaceId}:${leadId}`;
}

export function cachedLeadPhone(
  workspaceId: string,
  leadId: string,
): string | null | undefined {
  const key = phoneKey(workspaceId, leadId);
  if (!phones.has(key)) return undefined;
  return phones.get(key) ?? null;
}

export function cachedListingAddress(mls: string): string | null | undefined {
  const key = mls.trim().toUpperCase();
  if (!addresses.has(key)) return undefined;
  return addresses.get(key) ?? null;
}

export function rememberLeadListPhones(workspaceId: string, payload: unknown): void {
  const found = phonesFromLeadsPayload(payload);
  for (const [leadId, phone] of found) {
    phones.set(phoneKey(workspaceId, leadId), phone);
  }
}

export function phoneFromLeadPayload(payload: unknown): string | null {
  const lead = readLeadRecord(payload);
  const customer = lead?.customer;
  if (!customer || typeof customer !== "object") return null;
  const record = customer as { phone?: unknown; phoneE164?: unknown };
  const e164 = typeof record.phoneE164 === "string" ? record.phoneE164.trim() : "";
  if (e164) return e164;
  const phone = typeof record.phone === "string" ? record.phone.trim() : "";
  return phone || null;
}

export function addressFromPropertyPayload(payload: unknown): string | null {
  const parsed = unwrapPropertyDetail(payload);
  const line = parsed?.detail.addressLine?.trim() ?? "";
  if (!line) return null;
  const city = parsed?.detail.city?.trim() ?? "";
  return city ? `${line}, ${city}` : line;
}

export function leadSummaryFromDetail(payload: unknown): MobileLeadSummary | null {
  const lead = readLeadRecord(payload);
  if (!lead || typeof lead.id !== "string") return null;
  const status = asStatus(lead.status);
  const source = asSource(lead.source);
  const intent = asIntent(lead.intent);
  if (!status || !source || !intent) return null;
  const customer = readCustomer(lead.customer);
  return {
    id: lead.id,
    status,
    source,
    intent,
    score: typeof lead.score === "number" ? lead.score : 0,
    createdAt: typeof lead.createdAt === "string" ? lead.createdAt : "",
    updatedAt: typeof lead.updatedAt === "string" ? lead.updatedAt : "",
    statusChangedAt:
      typeof lead.statusChangedAt === "string" ? lead.statusChangedAt : "",
    isOnline: lead.isOnline === true,
    customer,
    assignedAgent: readAgent(lead.assignedAgent),
  };
}

export async function ensureLeadSummary(
  workspaceId: string,
  leadId: string,
): Promise<MobileLeadSummary | null> {
  const key = phoneKey(workspaceId, leadId);
  if (summaries.has(key)) return summaries.get(key) ?? null;
  const pending = inflightLeads.get(key);
  if (pending) return pending;
  const request = mobileApiClient
    .get<unknown>(`/leads/${encodeURIComponent(leadId)}`)
    .then((res) => {
      if (!res.ok) {
        summaries.set(key, null);
        if (!phones.has(key)) phones.set(key, null);
        return null;
      }
      const summary = leadSummaryFromDetail(res.data);
      const phone = phoneFromLeadPayload(res.data);
      summaries.set(key, summary);
      phones.set(key, phone);
      return summary;
    })
    .catch(() => {
      summaries.set(key, null);
      if (!phones.has(key)) phones.set(key, null);
      return null;
    })
    .finally(() => {
      inflightLeads.delete(key);
    });
  inflightLeads.set(key, request);
  return request;
}

export async function ensureListingAddress(mls: string): Promise<string | null> {
  const key = mls.trim().toUpperCase();
  if (!key) return null;
  if (addresses.has(key)) return addresses.get(key) ?? null;
  try {
    const res = await mobileApiClient.get<unknown>(
      `/properties/${encodeURIComponent(key)}`,
    );
    const address = res.ok ? addressFromPropertyPayload(res.data) : null;
    addresses.set(key, address);
    return address;
  } catch {
    addresses.set(key, null);
    return null;
  }
}

function readLeadRecord(payload: unknown): Record<string, unknown> | null {
  if (!payload || typeof payload !== "object") return null;
  const root = payload as Record<string, unknown>;
  if (root.lead && typeof root.lead === "object") {
    return root.lead as Record<string, unknown>;
  }
  const data = root.data;
  if (data && typeof data === "object") {
    const nested = data as Record<string, unknown>;
    if (nested.lead && typeof nested.lead === "object") {
      return nested.lead as Record<string, unknown>;
    }
  }
  if (typeof root.id === "string" && root.customer) return root;
  return null;
}

function readCustomer(value: unknown): MobileLeadSummary["customer"] {
  if (!value || typeof value !== "object") return null;
  const customer = value as Record<string, unknown>;
  if (typeof customer.id !== "string") return null;
  return {
    id: customer.id,
    name: typeof customer.name === "string" ? customer.name : null,
    email: typeof customer.email === "string" ? customer.email : null,
    phone: typeof customer.phone === "string" ? customer.phone : null,
    phoneE164: typeof customer.phoneE164 === "string" ? customer.phoneE164 : null,
  };
}

function readAgent(value: unknown): MobileLeadSummary["assignedAgent"] {
  if (!value || typeof value !== "object") return null;
  const agent = value as Record<string, unknown>;
  if (typeof agent.id !== "string") return null;
  return {
    id: agent.id,
    name: typeof agent.name === "string" ? agent.name : null,
    email: typeof agent.email === "string" ? agent.email : null,
  };
}

function asStatus(value: unknown): LeadStatus | null {
  switch (value) {
    case "NEW_LEAD":
    case "ATTEMPTED_CONTACT":
    case "CONTACTED":
    case "APPT_SET":
    case "APPT_MET":
    case "ACTIVE_CLIENT":
    case "PENDING_CLIENT":
    case "PAST_CLIENT":
    case "UNSUBSCRIBED":
      return value;
    default:
      return null;
  }
}

function asIntent(value: unknown): LeadIntent | null {
  switch (value) {
    case "BUYER":
    case "SELLER":
      return value;
    default:
      return null;
  }
}

function asSource(value: unknown): LeadSource | null {
  if (typeof value !== "string" || !LEAD_SOURCES.has(value)) return null;
  return value as LeadSource;
}
