import Anthropic from "@anthropic-ai/sdk";
import { betaZodOutputFormat } from "@anthropic-ai/sdk/helpers/beta/zod";
import type { z } from "zod";

export const AI_MODEL = "claude-opus-5-5";

export function aiEnabled(): boolean {
  return Boolean(process.env.ANTHROPIC_API_KEY);
}

export class AiError extends Error {
  constructor(
    public status: number,
    message: string,
  ) {
    super(message);
  }
}

let client: Anthropic | null = null;
function getClient(): Anthropic {
  if (!aiEnabled()) throw new AiError(503, "AI disabled: set ANTHROPIC_API_KEY");
  client ??= new Anthropic({ apiKey: process.env.ANTHROPIC_API_KEY });
  return client;
}

export async function askStructured<S extends z.ZodType>(
  system: string,
  user: string,
  schema: S,
): Promise<z.infer<S>> {
  const anthropic = getClient();
  try {
    const msg = await anthropic.beta.messages.parse({
      model: AI_MODEL,
      max_tokens: 16000,
      betas: ["server-side-fallback-2026-07-01"],
      fallbacks: "default",
      system: [{ type: "text", text: system, cache_control: { type: "ephemeral" } }],
      messages: [{ role: "user", content: user }],
      output_config: { format: betaZodOutputFormat(schema), effort: "low" },
    });
    if (msg.stop_reason === "refusal") {
      const why = msg.stop_details?.explanation ?? msg.stop_details?.category ?? "no details";
      throw new AiError(422, `Claude declined this request (${why}). Map or fix these rows manually.`);
    }
    if (msg.stop_reason === "max_tokens") {
      throw new AiError(502, "Claude's answer was cut off; try fewer rows.");
    }
    if (msg.parsed_output == null) throw new AiError(502, "Claude returned no usable output.");
    return msg.parsed_output;
  } catch (e) {
    throw toAiError(e);
  }
}

function toAiError(e: unknown): AiError {
  if (e instanceof AiError) return e;
  if (e instanceof Anthropic.AuthenticationError) {
    return new AiError(503, "ANTHROPIC_API_KEY missing/invalid");
  }
  if (e instanceof Anthropic.PermissionDeniedError) {
    return new AiError(503, "ANTHROPIC_API_KEY lacks permission for this model");
  }
  if (e instanceof Anthropic.RateLimitError) {
    return new AiError(429, "Claude rate limit reached; wait a moment and retry.");
  }
  if (e instanceof Anthropic.BadRequestError) {
    return new AiError(400, `Claude rejected the request: ${e.message}`);
  }
  if (e instanceof Anthropic.APIConnectionError) {
    return new AiError(502, "Could not reach the Claude API.");
  }
  if (e instanceof Anthropic.APIError) {
    return new AiError(502, `Claude API error ${e.status ?? ""}: ${e.message}`.trim());
  }
  return new AiError(500, e instanceof Error ? e.message : "Unknown AI error");
}

export function aiErrorResponse(e: unknown): Response {
  const err = toAiError(e);
  return Response.json({ error: err.message }, { status: err.status });
}
