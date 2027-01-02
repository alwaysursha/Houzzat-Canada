import { requireAgentContextFromRequest } from "@/lib/agent";
import { handleAgentLeadGet } from "@/lib/http/agent-lead-get";
import {
  AiSalesAssistantError,
  generateAiSalesAssistant,
  loadAiSalesAssistantStatus,
} from "@/lib/ai-sales-assistant/generate";
import {
  isAiSalesChannel,
  isAiSalesFeature,
  isAiSalesPurpose,
  isAiSalesTone,
} from "@/lib/ai-sales-assistant/policy";

export const runtime = "nodejs";

type Params = { params: Promise<{ id: string }> };

export async function GET(request: Request, { params }: Params) {
  return handleAgentLeadGet(
    request,
    params,
    "/api/agent/leads-v2/[id]/ai-assistant",
    ({ ctx, id }) => loadAiSalesAssistantStatus(ctx, id),
  );
}

export async function POST(request: Request, { params }: Params) {
  const ctx = await requireAgentContextFromRequest(request, {
    sideEffects: false,
  });
  if (!ctx) {
    return Response.json({ error: "Unauthorized" }, { status: 401 });
  }
  const { id } = await params;
  let body: Record<string, unknown> = {};
  try {
    body = (await request.json()) as Record<string, unknown>;
  } catch {
    return Response.json({ error: "Invalid JSON body" }, { status: 400 });
  }
  if (!isAiSalesFeature(body.feature)) {
    return Response.json({ error: "feature is required" }, { status: 400 });
  }
  try {
    const result = await generateAiSalesAssistant(ctx, id, {
      feature: body.feature,
      tone: isAiSalesTone(body.tone) ? body.tone : undefined,
      channel: isAiSalesChannel(body.channel) ? body.channel : undefined,
      purpose: isAiSalesPurpose(body.purpose) ? body.purpose : undefined,
      regenerate: body.regenerate === true,
    });
    return Response.json(result);
  } catch (error) {
    if (error instanceof AiSalesAssistantError) {
      return Response.json({ error: error.message }, { status: error.status });
    }
    return Response.json({ error: "Failed to generate" }, { status: 500 });
  }
}
