import { getPublicMortgageRates } from "@/lib/mortgage/rate-service";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function isLoopbackRequest(request: Request): boolean {
  try {
    const host = new URL(request.url).hostname;
    return host === "127.0.0.1" || host === "localhost" || host === "::1";
  } catch {
    return false;
  }
}

export async function GET(request: Request) {
  // Local preview reads the supplier and any saved reference, and does not write the platform cache.
  const persist = process.env.VERCEL === "1" && !isLoopbackRequest(request);
  const rates = await getPublicMortgageRates({ persist });
  return Response.json(rates);
}
