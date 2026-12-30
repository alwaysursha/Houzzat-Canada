/**
 * Marketing drip worker (local Mac / QA).
 *
 *   pnpm marketing:run
 */
import { config } from "dotenv";

config({ path: ".env.local" });
config();

async function main() {
  const { runMarketingWorkerTick } = await import("../src/lib/marketing/worker");
  const result = await runMarketingWorkerTick();
  console.log(JSON.stringify(result, null, 2));
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
