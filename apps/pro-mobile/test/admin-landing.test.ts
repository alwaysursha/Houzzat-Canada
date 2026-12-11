/**
 * Owners and admins cold-start on Agent Launchpad in both flavors.
 * The decision lives in shared JavaScript, so production and Dev use it.
 *
 * Run from apps/pro-mobile:
 *   pnpm exec tsx --tsconfig tsconfig.runtime.json test/admin-landing.test.ts
 */

import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  STARTUP_SURFACE,
  launchpadBackOpensCommandCentre,
} from "../src/lib/admin-landing";

assert.equal(STARTUP_SURFACE, "agent-launchpad");
assert.equal(launchpadBackOpensCommandCentre(), false);

const shell = readFileSync("src/screens/CommandCentreShell.tsx", "utf8");
const agent = readFileSync("src/screens/AgentShell.tsx", "utf8");
const root = readFileSync("src/navigation/AppRoot.tsx", "utf8");
const gradle = readFileSync("android/app/build.gradle", "utf8");

assert.equal(shell.includes("useState(true)"), true);
assert.ok(shell.indexOf("if (inAgentMode)") < shell.indexOf("overviewGreeting"));
assert.equal(shell.includes('metricValue">1'), false);
assert.equal(shell.includes("v2.0"), false);

const onBack = agent.slice(agent.indexOf("onBack: () => {"), agent.indexOf("isAtRoot:"));
assert.ok(onBack.includes("launchpadBackOpensCommandCentre()"));
assert.equal(
  onBack.includes("if (onReturnToCommandCentre)"),
  false,
);
const atRoot = agent.slice(agent.indexOf("isAtRoot: () =>"), agent.indexOf("const tabContext"));
assert.equal(atRoot.includes("!onReturnToCommandCentre"), false);

assert.ok(root.includes('role === "OWNER" || role === "ADMIN"'));
assert.ok(root.includes("<CommandCentreShell />"));
assert.equal(gradle.includes("DEV_FLAVOR"), true);
assert.equal(gradle.includes('versionName "2.0.2"'), true);
assert.equal(gradle.includes('versionName "3.0.0-dev"'), true);

console.log("admin-landing-ok");
