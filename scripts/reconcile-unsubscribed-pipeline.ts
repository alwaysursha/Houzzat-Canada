/**
 * One-shot, idempotent reconciliation of globally unsubscribed leads.
 * Prints aggregate counts only. Does not send email.
 * Run: pnpm exec tsx scripts/reconcile-unsubscribed-pipeline.ts
 */
import { reconcileGloballyUnsubscribedLeads } from "../src/lib/crm/unsubscribe-lead";

const counts = await reconcileGloballyUnsubscribedLeads();
console.log(JSON.stringify(counts));
