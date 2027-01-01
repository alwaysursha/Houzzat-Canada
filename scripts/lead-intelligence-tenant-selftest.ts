/**
 * Lead Intelligence tenant isolation selftest.
 * Run: node --import tsx scripts/lead-intelligence-tenant-selftest.ts
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { canUseCustomerScopedSignals } from "../src/lib/agent/lead-intelligence";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");

function read(rel: string) {
  return readFileSync(join(root, rel), "utf8");
}

function testAmbiguousLegacyExcluded() {
  assert.equal(
    canUseCustomerScopedSignals({
      leadWorkspaceId: null,
      customerWorkspaceId: "ws-1",
    }),
    false,
  );
  assert.equal(
    canUseCustomerScopedSignals({
      leadWorkspaceId: "ws-1",
      customerWorkspaceId: null,
    }),
    false,
  );
}

function testHotnessEngineVerifiesWorkspace() {
  const src = read("src/lib/agent/hotness.ts");
  assert.ok(src.includes("canUseCustomerScopedSignals"));
  assert.ok(src.includes("loadRequestScopedCustomerWorkspaces"));
  assert.ok(src.includes("workspaceMatches"));
  assert.ok(src.includes("if (!lead) return false"));
  assert.ok(src.includes("workspaceId: true"));
}

function testNoDemographicScoring() {
  const src = read("src/lib/agent/lead-intelligence.ts");
  for (const banned of [
    "mortgageFinancing",
    "ownsHome",
    "dateOfBirth",
    "gender",
    "ethnicity",
    "income",
  ]) {
    assert.equal(src.includes(banned), false, `must not score ${banned}`);
  }
}

function testNoAutomaticOutreach() {
  const files = [
    "src/lib/agent/lead-intelligence.ts",
    "src/lib/agent/hotness.ts",
    "src/components/agent/lead-profile-v2/LeadIntelligenceFollowUp.tsx",
  ];
  for (const rel of files) {
    const src = read(rel);
    assert.equal(src.includes("sendSms"), false, rel);
    assert.equal(src.includes("enrollCampaign"), false, rel);
    assert.equal(src.includes("status: \"CONTACTED\""), false, rel);
  }
}

testAmbiguousLegacyExcluded();
testHotnessEngineVerifiesWorkspace();
testNoDemographicScoring();
testNoAutomaticOutreach();
console.log("lead-intelligence-tenant-selftest: ok");
