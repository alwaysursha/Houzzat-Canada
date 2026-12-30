/**
 * Marketing drip worker (local Mac / QA).
 *
 *   pnpm marketing:run
 */
import { config } from "dotenv";
import { runMarketingWorkerTick } from "../src/lib/marketing/worker";

config({ path: ".env.local" });
config();

async function main() {
  const result = await runMarketingWorkerTick();
  console.log(JSON.stringify(result, null, 2));
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
