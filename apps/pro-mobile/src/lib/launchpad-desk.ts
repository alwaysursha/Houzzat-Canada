/**
 * Launchpad desk rows for the production mobile board.
 * Built from existing mobile v2 appointments, activity, and leads payloads.
 * Listing street addresses are resolved only on the website page, so a row
 * shows the MLS number the appointments API already returns.
 */

import type {
  AppointmentStatus,
  AppointmentType,
  MobileGlobalAppointment,
} from "../types/lead";

export const LAUNCHPAD_DIAL_KEYS = [
  "1",
  "2",
  "3",
  "4",
  "5",
  "6",
  "7",
  "8",
  "9",
  "*",
  "0",
  "#",
] as const;

export type LaunchpadActivityCategory =
  | "notes"
  | "views_favorites"
  | "agent_actions"
  | "communications"
  | "property_alerts";

export type LaunchpadActivityFilter = "all" | "listings" | "alerts" | "crm";

export type LaunchpadQueueFilter = "all" | "overdue" | "contact";

export type LaunchpadDeskActivity = {
  id: string;
  category: LaunchpadActivityCategory;
  name: string;
  action: string;
  whenLabel: string;
  kindLabel: string;
  leadId: string;
};

export type LaunchpadBookingRow = {
  id: string;
  title: string;
  who: string;
  whenLabel: string;
  awaiting: boolean;
  detail: string;
  leadId: string | null;
  mls: string | null;
  person: string;
  street: string;
  requestedLabel: string;
  kindLabel: string;
  phone: string | null;
  email: string | null;
};

export type LaunchpadAgendaRow = {
  id: string;
  dayLabel: string;
  title: string;
  whenLabel: string;
};

const TORONTO = "America/Toronto";

function asAppointmentType(value: string): AppointmentType | null {
  switch (value) {
    case "SHOWING":
    case "VIRTUAL_VIEWING":
    case "BUYER_SESSION":
    case "VALUATION_CALL":
      return value;
    default:
      return null;
  }
}

function asAppointmentStatus(value: string): AppointmentStatus | null {
  switch (value) {
    case "REQUESTED":
    case "CONFIRMED":
    case "RESCHEDULED":
    case "COMPLETED":
    case "CANCELLED":
      return value;
    default:
      return null;
  }
}

export function asActivityCategory(value: string): LaunchpadActivityCategory | null {
  switch (value) {
    case "notes":
    case "views_favorites":
    case "agent_actions":
    case "communications":
    case "property_alerts":
      return value;
    default:
      return null;
  }
}

export function appointmentTitle(type: AppointmentType): string {
  switch (type) {
    case "SHOWING":
      return "Buyer viewing";
    case "VIRTUAL_VIEWING":
      return "Virtual viewing";
    case "BUYER_SESSION":
      return "Buyer consultation";
    case "VALUATION_CALL":
      return "Valuation call";
    default: {
      const unreachable: never = type;
      return unreachable;
    }
  }
}

export function appointmentKindLabel(type: AppointmentType): string {
  switch (type) {
    case "SHOWING":
    case "VIRTUAL_VIEWING":
      return "Viewing";
    case "VALUATION_CALL":
      return "Listing Presentation";
    case "BUYER_SESSION":
      return "Buyer consultation";
    default: {
      const unreachable: never = type;
      return unreachable;
    }
  }
}

export function streetAddress(raw: string): string {
  const withoutPostal = raw
    .replace(/\b[ABCEGHJ-NPRSTVXY]\d[ABCEGHJ-NPRSTV-Z][ -]?\d[ABCEGHJ-NPRSTV-Z]\d\b/gi, "")
    .replace(/\b\d{5}(?:-\d{4})?\b/g, "");
  const parts = withoutPostal
    .split(",")
    .map((part) =>
      part
        .replace(/\b(?:AB|BC|MB|NB|NL|NS|NT|NU|ON|PE|QC|SK|YT|Ontario|Canada)\b/gi, "")
        .replace(/\s+/g, " ")
        .trim(),
    )
    .filter(Boolean);
  const unique: string[] = [];
  for (const part of parts) {
    const key = part.toLowerCase();
    if (unique.some((prev) => prev.toLowerCase() === key || prev.toLowerCase().includes(key))) {
      continue;
    }
    unique.push(part);
  }
  return unique.join(", ");
}

function personName(person: { name: string | null; email: string | null } | null): string {
  return person?.name?.trim() || person?.email?.trim() || "Lead";
}

function formatWhen(iso: string): string {
  return new Date(iso).toLocaleString("en-CA", {
    timeZone: TORONTO,
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
}

function formatDay(iso: string): string {
  return new Date(iso).toLocaleString("en-CA", {
    timeZone: TORONTO,
    month: "short",
    day: "numeric",
  });
}

function formatClock(iso: string): string {
  return new Date(iso).toLocaleString("en-CA", {
    timeZone: TORONTO,
    hour: "numeric",
    minute: "2-digit",
  });
}

function isBooking(
  status: AppointmentStatus,
  startsAt: string | null,
  now: number,
): boolean {
  switch (status) {
    case "REQUESTED":
      return true;
    case "CONFIRMED":
    case "RESCHEDULED":
      return Boolean(startsAt) && new Date(startsAt as string).getTime() >= now;
    case "COMPLETED":
    case "CANCELLED":
      return false;
    default: {
      const unreachable: never = status;
      return unreachable;
    }
  }
}

function isUpcoming(status: AppointmentStatus, startsAt: string | null, now: number): boolean {
  if (!startsAt || new Date(startsAt).getTime() < now) return false;
  switch (status) {
    case "CONFIRMED":
    case "RESCHEDULED":
      return true;
    case "REQUESTED":
    case "COMPLETED":
    case "CANCELLED":
      return false;
    default: {
      const unreachable: never = status;
      return unreachable;
    }
  }
}

export function listingPlace(mls: string | null, address?: string | null): string {
  const street = address?.trim();
  if (street) return street;
  if (mls) return `MLS ${mls}`;
  return "No property attached";
}

export function launchpadBookings(
  rows: MobileGlobalAppointment[],
  now = Date.now(),
  addresses?: ReadonlyMap<string, string | null>,
): LaunchpadBookingRow[] {
  return rows
    .filter((row) => {
      const status = asAppointmentStatus(row.status);
      return status ? isBooking(status, row.startsAt, now) : false;
    })
    .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime())
    .slice(0, 6)
    .map((row) => {
      const type = asAppointmentType(row.type);
      const title = type ? appointmentTitle(type) : row.type;
      const name = personName(row.customer ?? row.lead?.customer ?? null);
      const place = listingPlace(
        row.listingMls,
        row.listingMls ? addresses?.get(row.listingMls) : null,
      );
      const awaiting = row.status === "REQUESTED";
      const street =
        place.startsWith("MLS ") || place === "No property attached" ? "" : streetAddress(place);
      return {
        id: row.id,
        title,
        who: `${name} · ${place}`,
        whenLabel: row.startsAt
          ? formatWhen(row.startsAt)
          : `${formatWhen(row.createdAt)} requested`,
        awaiting,
        detail:
          row.notes?.trim() ||
          `${name} asked for ${title.toLowerCase()} at ${place}.`,
        leadId: row.leadId ?? row.lead?.id ?? null,
        mls: row.listingMls?.trim() || null,
        person: name,
        street,
        requestedLabel: formatWhen(row.createdAt),
        kindLabel: type ? appointmentKindLabel(type) : "Appointment",
        phone: row.customer?.phone?.trim() || null,
        email: row.customer?.email?.trim() || null,
      };
    });
}

export function launchpadAgenda(
  rows: MobileGlobalAppointment[],
  now = Date.now(),
): LaunchpadAgendaRow[] {
  return rows
    .filter((row) => {
      const status = asAppointmentStatus(row.status);
      return status ? isUpcoming(status, row.startsAt, now) : false;
    })
    .sort(
      (a, b) =>
        new Date(a.startsAt ?? 0).getTime() - new Date(b.startsAt ?? 0).getTime(),
    )
    .slice(0, 4)
    .map((row) => {
      const type = asAppointmentType(row.type);
      const title = type ? appointmentTitle(type) : row.type;
      const name = personName(row.customer ?? row.lead?.customer ?? null);
      return {
        id: row.id,
        dayLabel: row.startsAt ? formatDay(row.startsAt) : "",
        title,
        whenLabel: `${row.startsAt ? formatClock(row.startsAt) : ""} · ${name}`,
      };
    });
}

export function activityMatches(
  filter: LaunchpadActivityFilter,
  category: LaunchpadActivityCategory,
): boolean {
  switch (filter) {
    case "all":
      return true;
    case "listings":
      return category === "views_favorites";
    case "alerts":
      return category === "property_alerts";
    case "crm":
      return category === "agent_actions" || category === "notes";
    default: {
      const unreachable: never = filter;
      return unreachable;
    }
  }
}

export function activityKindLabel(category: LaunchpadActivityCategory): string {
  switch (category) {
    case "views_favorites":
      return "Listing views";
    case "property_alerts":
      return "Alert opened";
    case "communications":
      return "Message";
    case "notes":
    case "agent_actions":
      return "CRM update";
    default: {
      const unreachable: never = category;
      return unreachable;
    }
  }
}

export function dialDigits(value: string): string {
  return value.replace(/[^\d+]/g, "");
}

export function isDialable(value: string): boolean {
  return dialDigits(value).length >= 7;
}

export function telHref(value: string): string {
  return `tel:${value.replace(/[^\d+*#]/g, "")}`;
}

export function phonesFromLeadsPayload(payload: unknown): Map<string, string> {
  const phones = new Map<string, string>();
  const leads = readLeadRows(payload);
  for (const lead of leads) {
    const phone = readPhone(lead);
    if (lead.id && phone) phones.set(lead.id, phone);
  }
  return phones;
}

function readLeadRows(payload: unknown): Array<{ id: string; phone: string | null }> {
  const bag = unwrapRecord(payload);
  const rows = bag?.leads;
  if (!Array.isArray(rows)) return [];
  return rows.flatMap((row) => {
    if (!row || typeof row !== "object") return [];
    const record = row as Record<string, unknown>;
    const id = typeof record.id === "string" ? record.id : "";
    return [{ id, phone: readPhone(record) }];
  });
}

function unwrapRecord(payload: unknown): Record<string, unknown> | null {
  if (!payload || typeof payload !== "object") return null;
  const root = payload as Record<string, unknown>;
  const nested = root.data;
  if (nested && typeof nested === "object" && !Array.isArray(nested)) {
    const inner = nested as Record<string, unknown>;
    if (Array.isArray(inner.leads) || Array.isArray(inner.items)) return inner;
    const deeper = inner.data;
    if (deeper && typeof deeper === "object" && !Array.isArray(deeper)) {
      return deeper as Record<string, unknown>;
    }
  }
  return root;
}

function readPhone(record: { phone?: unknown; customer?: unknown }): string | null {
  if (typeof record.phone === "string" && record.phone.trim()) return record.phone.trim();
  const customer = record.customer;
  if (!customer || typeof customer !== "object") return null;
  const phone = (customer as { phone?: unknown }).phone;
  return typeof phone === "string" && phone.trim() ? phone.trim() : null;
}

export type LeadPresence = "online" | "hot";

export function onlineLeadIds<T extends { id: string; isOnline?: boolean }>(
  rows: T[],
): string[] {
  return rows.filter((row) => row.isOnline === true).map((row) => row.id);
}

export function leadsForPresence<T extends { id: string; isOnline?: boolean }>(
  rows: T[],
  presence: LeadPresence | null,
  focusIds: readonly string[],
): T[] {
  switch (presence) {
    case "online": {
      const focus = new Set(focusIds);
      const seen = new Set<string>();
      const matched: T[] = [];
      for (const row of rows) {
        if (row.isOnline !== true && !focus.has(row.id)) continue;
        if (seen.has(row.id)) continue;
        seen.add(row.id);
        matched.push(row);
      }
      return matched;
    }
    case "hot": {
      const focus = new Set(focusIds);
      return rows.filter((row) => focus.has(row.id));
    }
    case null:
      return rows;
    default: {
      const unreachable: never = presence;
      return unreachable;
    }
  }
}

export function missingFocusIds(
  rows: readonly { id: string }[],
  focusIds: readonly string[],
): string[] {
  const have = new Set(rows.map((row) => row.id));
  return focusIds.filter((id) => !have.has(id));
}

export function readActivityItems(payload: unknown): LaunchpadDeskActivity[] {
  const bag = unwrapRecord(payload);
  const raw = bag?.items ?? bag?.activity;
  if (!Array.isArray(raw)) return [];
  return raw.flatMap((row) => {
    if (!row || typeof row !== "object") return [];
    const item = row as Record<string, unknown>;
    const category =
      typeof item.category === "string" ? asActivityCategory(item.category) : null;
    const id = typeof item.id === "string" ? item.id : "";
    const leadId = typeof item.leadId === "string" ? item.leadId : "";
    const createdAt = typeof item.createdAt === "string" ? item.createdAt : "";
    if (!category || !id || !leadId || !createdAt) return [];
    const actor = typeof item.actorName === "string" ? item.actorName.trim() : "";
    const leadName = typeof item.leadName === "string" ? item.leadName.trim() : "";
    const action = typeof item.action === "string" ? item.action : "";
    return [
      {
        id,
        category,
        name: actor || leadName || "Lead",
        action,
        whenLabel: formatClock(createdAt),
        kindLabel: activityKindLabel(category),
        leadId,
      },
    ];
  });
}
