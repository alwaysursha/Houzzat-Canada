import { handleAgentLeadGet } from "@/lib/http/agent-lead-get";
import { loadLeadPropertyMatching } from "@/lib/agent/load-lead-property-matching";

type Params = { params: Promise<{ id: string }> };

export async function GET(request: Request, { params }: Params) {
  return handleAgentLeadGet(
    request,
    params,
    "/api/agent/leads-v2/[id]/property-matching",
    ({ ctx, id }) => loadLeadPropertyMatching(ctx, id),
  );
}
