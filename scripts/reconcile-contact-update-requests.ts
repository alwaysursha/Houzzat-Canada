/**
 * Idempotent reconciliation of pending contact-update requests whose current
 * phone or email was verified after the request. Prints aggregate counts.
 * Does not send email or change verification evidence.
 * Run: pnpm exec tsx scripts/reconcile-contact-update-requests.ts
 */
import { reconcileVerifiedContactUpdateRequests } from "../src/lib/agent/reconcile-contact-update-requests";
import { prisma } from "../src/lib/prisma";

async function main() {
  const counts = await reconcileVerifiedContactUpdateRequests();
  console.log(JSON.stringify(counts));
}

main()
  .catch((error: unknown) => {
    console.error(error instanceof Error ? error.name : "error");
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
