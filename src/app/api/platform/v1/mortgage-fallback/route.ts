import { PlatformApiError } from "@/lib/platform/api/handler";
import { runPlatformRouteWithOperator } from "@/lib/platform/api/route";
import {
  readMortgageFallbackRate,
  saveMortgageFallbackRate,
} from "@/lib/mortgage/rate-service";
import { validFallbackRate } from "@/lib/mortgage/rate-policy";

export const runtime = "nodejs";

export async function GET() {
  return runPlatformRouteWithOperator(async () => readMortgageFallbackRate());
}

export async function PUT(request: Request) {
  return runPlatformRouteWithOperator(async (operator) => {
    const body = (await request.json().catch(() => null)) as { rate?: unknown } | null;
    const rate = validFallbackRate(body?.rate);
    if (rate == null) {
      throw new PlatformApiError(
        "Enter a fallback rate greater than 0 and at most 30.",
        400,
        "INVALID_FALLBACK_RATE",
      );
    }
    return saveMortgageFallbackRate({ operatorId: operator.operatorId, rate });
  });
}
