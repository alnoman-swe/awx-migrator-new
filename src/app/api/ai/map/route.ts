import { z } from "zod";
import { ENTITY_META } from "@/lib/entities/meta";
import { aiEnabled, aiErrorResponse } from "@/lib/ai/client";
import { suggestMapping } from "@/lib/ai/map";

export const runtime = "nodejs";
export const maxDuration = 300;

const Body = z.object({
  entity: z.string(),
  headers: z.array(z.string().max(500)).min(1).max(300),
  sample: z.array(z.record(z.string(), z.coerce.string())).max(8),
});

export async function POST(req: Request) {
  if (!aiEnabled()) return Response.json({ error: "AI disabled: set ANTHROPIC_API_KEY" }, { status: 503 });
  const parsed = Body.safeParse(await req.json().catch(() => null));
  if (!parsed.success) {
    return Response.json({ error: `Invalid body: ${z.prettifyError(parsed.error)}` }, { status: 400 });
  }
  const meta = ENTITY_META.find((m) => m.key === parsed.data.entity);
  if (!meta) return Response.json({ error: `Unknown entity "${parsed.data.entity}"` }, { status: 400 });
  try {
    return Response.json(await suggestMapping(meta, parsed.data.headers, parsed.data.sample));
  } catch (e) {
    return aiErrorResponse(e);
  }
}
