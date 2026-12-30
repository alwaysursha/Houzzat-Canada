import { NextResponse } from "next/server";
import { runMarketingWorkerTick } from "@/lib/marketing/worker";
import { isIsolatedCmaStagingRuntime } from "@/lib/staging/isolation";

function authorizeMarketingCron(request: Request): boolean {
  if (isIsolatedCmaStagingRuntime()) return false;
  const secret =
    process.env.MARKETING_CRON_SECRET?.trim() ||
    process.env.MONITOR_CRON_SECRET?.trim() ||
    process.env.DIGEST_CRON_SECRET?.trim() ||
    process.env.CRON_SECRET?.trim();
  if (!secret) return false;
  const header = request.headers.get("x-marketing-cron-secret");
  const monitorHeader = request.headers.get("x-monitor-cron-secret");
  const digestHeader = request.headers.get("x-digest-cron-secret");
  const auth = request.headers.get("authorization");
  if (header && header === secret) return true;
  if (monitorHeader && monitorHeader === secret) return true;
  if (digestHeader && digestHeader === secret) return true;
  if (auth === `Bearer ${secret}`) return true;
  return false;
}

export async function POST(request: Request) {
  if (!authorizeMarketingCron(request)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const result = await runMarketingWorkerTick();
  return NextResponse.json({ ok: true, job: "marketing", ...result });
}

export async function GET(request: Request) {
  if (!authorizeMarketingCron(request)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  return NextResponse.json({
    ok: true,
    job: "marketing",
    schedule: "Piggybacks the monitors LaunchAgent every ~10 minutes",
  });
}
