import { loadLeadProfileV2SavedSearches } from "@/lib/agent/lead-profile-v2/load-saved-searches";
import { mobileLeadPanel } from "@/lib/mobile/v2/lead-panel";

export const runtime = "nodejs";

type Params = { params: Promise<{ leadId: string }> };

export async function GET(request: Request, { params }: Params) {
  return mobileLeadPanel(request, params, loadLeadProfileV2SavedSearches);
}
