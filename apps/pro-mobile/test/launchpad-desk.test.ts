import assert from "node:assert/strict";
import {
  activityMatches,
  appointmentKindLabel,
  isDialable,
  launchpadAgenda,
  launchpadBookings,
  leadsForPresence,
  listingPlace,
  missingFocusIds,
  streetAddress,
  telHref,
} from "../src/lib/launchpad-desk";
import {
  addressFromPropertyPayload,
  leadSummaryFromDetail,
  phoneFromLeadPayload,
} from "../src/lib/lead-contact-cache";
import type { MobileGlobalAppointment } from "../src/types/lead";

const now = Date.parse("2026-11-28T17:00:00.000Z");

const rows: MobileGlobalAppointment[] = [
  {
    id: "req",
    type: "SHOWING",
    status: "REQUESTED",
    startsAt: null,
    endsAt: null,
    listingMls: "W123",
    notes: "Saturday",
    videoJoinUrl: null,
    createdAt: "2026-11-28T16:00:00.000Z",
    updatedAt: "2026-11-28T16:00:00.000Z",
    leadId: "l1",
    customer: { name: "Ada Buyer", email: "a@x.com", phone: "+1" },
    lead: null,
  },
  {
    id: "val",
    type: "VALUATION_CALL",
    status: "CONFIRMED",
    startsAt: "2026-11-29T15:00:00.000Z",
    endsAt: null,
    listingMls: null,
    notes: null,
    videoJoinUrl: null,
    createdAt: "2026-11-27T16:00:00.000Z",
    updatedAt: "2026-11-27T16:00:00.000Z",
    leadId: "l2",
    customer: { name: "Sam Seller", email: null, phone: null },
    lead: null,
  },
  {
    id: "old",
    type: "SHOWING",
    status: "COMPLETED",
    startsAt: "2026-11-01T15:00:00.000Z",
    endsAt: null,
    listingMls: null,
    notes: null,
    videoJoinUrl: null,
    createdAt: "2026-11-01T15:00:00.000Z",
    updatedAt: "2026-11-01T15:00:00.000Z",
    leadId: "l3",
    customer: null,
    lead: null,
  },
];

const bookings = launchpadBookings(rows, now);
assert.equal(bookings[0]?.title, "Buyer viewing");
assert.equal(bookings[0]?.awaiting, true);
assert.equal(bookings[1]?.title, "Valuation call");
assert.equal(bookings.some((row) => row.id === "old"), false);

const agenda = launchpadAgenda(rows, now);
assert.deepEqual(
  agenda.map((row) => row.id),
  ["val"],
);
assert.equal(activityMatches("listings", "views_favorites"), true);
assert.equal(activityMatches("crm", "communications"), false);
assert.equal(activityMatches("alerts", "property_alerts"), true);
assert.equal(isDialable("4165551212"), true);
assert.equal(isDialable("123"), false);
assert.equal(telHref("(416) 555-1212"), "tel:4165551212");

const roster = [
  { id: "on", isOnline: true },
  { id: "off", isOnline: false },
  { id: "hot", isOnline: false },
];
assert.deepEqual(
  leadsForPresence(roster, "online", ["hot"]).map((row) => row.id),
  ["on", "hot"],
);
assert.deepEqual(
  leadsForPresence(roster, "hot", ["hot"]).map((row) => row.id),
  ["hot"],
);
assert.deepEqual(leadsForPresence(roster, null, ["hot"]).map((row) => row.id), [
  "on",
  "off",
  "hot",
]);
assert.deepEqual(missingFocusIds(roster, ["hot", "missing"]), ["missing"]);
assert.equal(listingPlace("W1", "10 King St, Toronto"), "10 King St, Toronto");
assert.equal(
  streetAddress("255 Porter Street 2, Ottawa, ON L1J 1N0, Ottawa"),
  "255 Porter Street 2, Ottawa",
);
assert.equal(streetAddress("10 King St, Toronto, Toronto"), "10 King St, Toronto");
assert.equal(appointmentKindLabel("SHOWING"), "Viewing");
assert.equal(appointmentKindLabel("VALUATION_CALL"), "Listing Presentation");
assert.equal(listingPlace("W1", null), "MLS W1");
assert.equal(listingPlace(null, "  "), "No property attached");

assert.equal(
  phoneFromLeadPayload({
    lead: { customer: { phone: "4165551212", phoneE164: "+14165551212" } },
  }),
  "+14165551212",
);
assert.equal(
  addressFromPropertyPayload({
    ok: true,
    data: { detail: { addressLine: "10 King St", city: "Toronto" }, saved: false },
  }),
  "10 King St, Toronto",
);
const summary = leadSummaryFromDetail({
  lead: {
    id: "lead-1",
    status: "NEW_LEAD",
    source: "HOME_VALUATION",
    intent: "SELLER",
    score: 70,
    createdAt: "2026-11-28T00:00:00.000Z",
    updatedAt: "2026-11-28T00:00:00.000Z",
    statusChangedAt: "2026-11-28T00:00:00.000Z",
    customer: { id: "c1", name: "Sam", email: "s@x.com", phone: "4165551212" },
    assignedAgent: null,
  },
});
assert.equal(summary?.id, "lead-1");
assert.equal(summary?.intent, "SELLER");
assert.equal(leadSummaryFromDetail({ lead: { id: "x", status: "NOPE" } }), null);
console.log("desk-logic-ok");
