/**
 * Intelligent Follow-up Automation worker (local Mac / QA).
 *
 *   pnpm intelligent-automation:run
 */
import { config } from "dotenv";
import { runIntelligentAutomationWorkerTick } from "../src/lib/intelligent-automation/engine";

config({ path: ".env.local" });
config();

async function main() {
  const result = await runIntelligentAutomationWorkerTick();
  console.log(JSON.stringify(result, null, 2));
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
