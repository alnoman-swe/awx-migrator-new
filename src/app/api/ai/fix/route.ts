import { z } from "zod";
import { ENTITY_META } from "@/lib/entities/meta";
import { aiEnabled, aiErrorResponse } from "@/lib/ai/client";
import { suggestFixes } from "@/lib/ai/fix";

export const runtime = "nodejs";
export const maxDuration = 300;

const Body = z.object({
  entity: z.string(),
  rows: z
    .array(
      z.object({
        index: z.number().int().nonnegative(),
        data: z.record(z.string(), z.union([z.string(), z.number(), z.boolean(), z.null()])),
        errors: z.array(z.object({ field: z.string(), message: z.string() })).min(1),
      }),
    )
    .min(1)
    .max(50),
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
    return Response.json({ fixes: await suggestFixes(meta, parsed.data.rows) });
  } catch (e) {
    return aiErrorResponse(e);
  }
}
