/**
 * Desktop Agent CRM Properties — native-parity helpers and wiring locks.
 * Run: pnpm agent-crm-properties:selftest
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import {
  AGENT_STATUS_TAGS,
  statusForTransaction,
  statusTagEnabled,
} from "../src/lib/agent/properties/listing-status";
import {
  listingsForAgentQuery,
  missingMlsNumbers,
  parseAgentPropertyQuery,
  propertiesBrowsePhase,
} from "../src/lib/agent/properties/search-query";
import { presentTransactionPrice } from "../src/lib/agent/properties/transaction-price";
import {
  agentMlsBatchSearchPath,
  buildAgentPropertiesFeedQuery,
  buildAgentPropertiesSearchQuery,
} from "../src/lib/agent/properties/query-string";
import { DEFAULT_AGENT_PROPERTY_FILTERS } from "../src/lib/agent/properties/types";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");

function read(rel: string) {
  return readFileSync(join(root, rel), "utf8");
}

assert.equal(propertiesBrowsePhase(""), "feed");
assert.equal(propertiesBrowsePhase("ab"), "short");
assert.equal(propertiesBrowsePhase("toronto"), "search");

const mlsQuery = parseAgentPropertyQuery("C1234567 W7654321");
assert.equal(mlsQuery.kind, "mls");
if (mlsQuery.kind === "mls") {
  assert.deepEqual(mlsQuery.mlsNumbers, ["C1234567", "W7654321"]);
}
assert.equal(parseAgentPropertyQuery("C123").kind, "mls-prefix");
assert.equal(parseAgentPropertyQuery("123 King Street").kind, "address");

const cards = [
  { mlsNumber: "C1234567" },
  { mlsNumber: "X0000001" },
];
assert.deepEqual(
  listingsForAgentQuery(mlsQuery, cards).map((card) => card.mlsNumber),
  ["C1234567"],
);
assert.deepEqual(missingMlsNumbers(mlsQuery, cards), ["W7654321"]);

assert.equal(statusForTransaction("LEASE", "SOLD"), "ACTIVE");
assert.equal(statusForTransaction("SALE", "LEASED"), "ACTIVE");
assert.equal(
  statusTagEnabled("LEASE", AGENT_STATUS_TAGS.find((tag) => tag.key === "sold")!),
  false,
);

const sold = presentTransactionPrice({
  status: "SOLD",
  transactionType: "SALE",
  listPrice: 1000000,
  soldPrice: 950000,
  soldAt: "2026-01-15T00:00:00.000Z",
});
assert.equal(sold.primaryLabel, "Sold Price");
assert.ok(sold.primaryAmount?.includes("950"));
assert.ok(sold.secondaryAmount?.includes("1,000,000") || sold.secondaryAmount?.includes("1000000") || sold.secondaryAmount);

const leasedMissing = presentTransactionPrice({
  status: "LEASED",
  transactionType: "LEASE",
  listPrice: 3200,
  soldPrice: null,
});
assert.equal(leasedMissing.unavailable, "Leased price unavailable");

assert.match(
  buildAgentPropertiesFeedQuery(DEFAULT_AGENT_PROPERTY_FILTERS),
  /\/api\/agent\/properties\/search\?/,
);
assert.match(
  buildAgentPropertiesSearchQuery({
    q: "King",
    filters: DEFAULT_AGENT_PROPERTY_FILTERS,
  }),
  /mode=address/,
);
assert.match(agentMlsBatchSearchPath(["C1234567"]), /mode=exact/);

const agentPage = read("src/app/(agent)/agent/search/page.tsx");
assert.match(agentPage, /AgentPropertiesExperience/);
assert.doesNotMatch(agentPage, /from "@\/components\/listings\/SearchExperience"/);
assert.doesNotMatch(agentPage, /-mx-/);
assert.doesNotMatch(agentPage, /overflow-hidden/);
assert.match(agentPage, /min-w-0/);

const publicSearch = read("src/app/(marketing)/search/search-operational.tsx");
assert.match(publicSearch, /SearchExperience/);
const adminSearch = read("src/app/(admin)/admin/search/page.tsx");
assert.match(adminSearch, /SearchExperience/);

const shell = read("src/components/agent/AgentShell.tsx");
assert.match(shell, /href: "\/agent\/search"/);
assert.match(shell, /label: "Properties"/);

const searchRoute = read("src/app/api/agent/properties/search/route.ts");
assert.match(searchRoute, /requireAgentPropertiesContext/);
assert.match(searchRoute, /resolveAgentPropertyEntitlement/);
assert.doesNotMatch(searchRoute, /authorizeMobileWorkspaceAccess/);

const detailRoute = read("src/app/api/agent/properties/[mlsNumber]/route.ts");
assert.match(detailRoute, /loadListingForDetailPage/);
assert.match(detailRoute, /entitlementFilteringEnabled: true/);
assert.doesNotMatch(detailRoute, /authorizeMobileWorkspaceAccess/);

const savedRoute = read("src/app/api/agent/properties/[mlsNumber]/saved/route.ts");
assert.match(savedRoute, /saveListingForUser/);
assert.match(savedRoute, /unsaveListingForUser/);
assert.match(savedRoute, /access\.ctx\.user\.id/);

const mobileSavedRoute = read(
  "src/app/api/mobile/v2/properties/[mlsNumber]/saved/route.ts",
);
assert.match(mobileSavedRoute, /saveListingForUser\(access\.userId/);
assert.match(mobileSavedRoute, /authorizeMobileWorkspaceAccess/);

const savedListRoute = read("src/app/api/agent/properties/saved/route.ts");
assert.match(savedListRoute, /listSavedMlsForUser/);
assert.match(savedListRoute, /loadSavedListingCardsForUser/);

const plannerRoute = read("src/app/api/agent/leads/[id]/viewings-planner/route.ts");
assert.match(plannerRoute, /getOrCreateProDraftTour/);
assert.match(plannerRoute, /requireAgentViewingsAccess/);
assert.doesNotMatch(plannerRoute, /authorizeMobileLeadAccess/);

const experience = read(
  "src/components/agent/properties/AgentPropertiesExperience.tsx",
);
assert.match(experience, /\/api\/agent\/shortlist-email/);
assert.match(experience, /Email to lead/);
assert.match(experience, /Plan viewings/);
assert.match(experience, /min-w-0/);
assert.match(experience, /visibilitychange/);
assert.match(experience, /refreshShortlistState/);
assert.doesNotMatch(experience, /SearchExperience/);
assert.doesNotMatch(experience, /listing-access/);

const detailUi = read(
  "src/components/agent/properties/AgentPropertyDetailModal.tsx",
);
assert.match(detailUi, /\/api\/agent\/properties\//);
assert.match(detailUi, /listing-share/);
assert.match(detailUi, /max-w-\[1200px\]/);
assert.match(detailUi, /92dvh/);
assert.match(detailUi, /sm:rounded-2xl/);
assert.doesNotMatch(detailUi, /ml-auto/);
assert.doesNotMatch(detailUi, /Sign in to view/);
assert.doesNotMatch(detailUi, /Create an account/);

const mobileSearch = read("src/app/api/mobile/v2/properties/search/route.ts");
assert.match(mobileSearch, /authorizeMobileWorkspaceAccess/);

const nativeScreen = read(
  "apps/pro-mobile/src/screens/PropertiesSearchScreen.tsx",
);
assert.match(nativeScreen, /Email to lead/);

console.log("agent-crm-properties:selftest ok");
