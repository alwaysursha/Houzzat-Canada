/**
 * Provider-neutral completion. Reuses the existing optional OpenAI key.
 * Missing credentials, HTTP failures, and empty replies return null so callers
 * can use the deterministic intelligence fallback.
 */

export type AiCompletionRequest = {
  system: string;
  user: string;
  maxTokens: number;
};

export type AiCompletion = {
  text: string;
  model: string;
  provider: "openai";
  inputTokens: number;
  outputTokens: number;
};

const DEFAULT_MODEL = "gpt-4o-mini";
const MAX_PROMPT_CHARS = 12_000;

export function aiProviderConfigured(): boolean {
  return Boolean(process.env.OPENAI_API_KEY?.trim());
}

export function aiProviderModel(): string {
  return process.env.OPENAI_MODEL?.trim() || DEFAULT_MODEL;
}

export async function completeAiText(
  request: AiCompletionRequest,
): Promise<AiCompletion | null> {
  const key = process.env.OPENAI_API_KEY?.trim();
  if (!key) return null;
  const model = aiProviderModel();
  const system = request.system.slice(0, 2_000);
  const user = request.user.slice(0, MAX_PROMPT_CHARS);
  const maxTokens = Math.max(64, Math.min(request.maxTokens, 700));
  try {
    const res = await fetch("https://api.openai.com/v1/chat/completions", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${key}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        model,
        temperature: 0.2,
        max_tokens: maxTokens,
        messages: [
          { role: "system", content: system },
          { role: "user", content: user },
        ],
      }),
    });
    if (!res.ok) return null;
    const data = (await res.json()) as {
      choices?: { message?: { content?: string } }[];
      usage?: { prompt_tokens?: number; completion_tokens?: number };
    };
    const text = data.choices?.[0]?.message?.content?.trim();
    if (!text) return null;
    return {
      text: text.slice(0, 4_000),
      model,
      provider: "openai",
      inputTokens: data.usage?.prompt_tokens ?? estimateTokens(system + user),
      outputTokens: data.usage?.completion_tokens ?? estimateTokens(text),
    };
  } catch {
    return null;
  }
}

export function estimateTokens(text: string): number {
  return Math.max(1, Math.ceil(text.length / 4));
}

/** gpt-4o-mini public list prices, USD per token. Estimates only. */
export function estimateOpenAiCostUsd(input: {
  inputTokens: number;
  outputTokens: number;
}): number {
  const cost =
    input.inputTokens * (0.15 / 1_000_000) +
    input.outputTokens * (0.6 / 1_000_000);
  return Math.round(cost * 1_000_000) / 1_000_000;
}
