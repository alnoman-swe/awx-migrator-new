import { z } from "zod";
import type { EntityKey, ProgressEvent } from "@/lib/types";

export const ENTITY_KEYS = [
  "vendors",
  "clients",
  "vehicles",
  "leads",
  "services",
  "labor",
  "materials",
  "invoices",
  "payments",
] as const satisfies readonly EntityKey[];

export const entitySchema = z.enum(ENTITY_KEYS);
export const strategySchema = z.enum(["skip", "update", "create"]);
export const policySchema = z.enum(["skip-bad-rows", "stop"]);

export const rowsSchema = z
  .array(
    z.object({
      index: z.number().int().nonnegative(),
      data: z.record(z.string(), z.union([z.string(), z.number(), z.boolean(), z.null()])),
    }),
  )
  .max(100_000)
  .refine((rows) => new Set(rows.map((r) => r.index)).size === rows.length, "Row indexes must be unique");

export const mappingSchema = z.object({
  field: z.string(),
  source: z.string().nullable(),
  sources: z.array(z.string()).optional(),
  transform: z.enum([
    "none", "trim", "upper", "lower", "title", "phone", "email", "number", "int", "bool", "date",
    "first_name", "last_name", "vehicle_year", "vehicle_make", "vehicle_model", "concat", "constant",
  ]),
  constant: z.string().optional(),
});

export const templateSchema = z.object({
  name: z.string().min(1).max(100),
  entity: entitySchema,
  mappings: z.array(mappingSchema),
});

export const json = (data: unknown, status = 200) => Response.json(data, { status });

export async function parseBody<T extends z.ZodType>(
  req: Request,
  schema: T,
): Promise<{ data: z.infer<T> } | { error: Response }> {
  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return { error: json({ error: "Body must be JSON" }, 400) };
  }
  const r = schema.safeParse(body);
  if (!r.success) {
    const msg = r.error.issues.slice(0, 5).map((i) => `${i.path.join(".") || "body"}: ${i.message}`);
    return { error: json({ error: msg.join("; ") }, 400) };
  }
  return { data: r.data };
}

/** Streams ProgressEvents as NDJSON; the job keeps running if the client disconnects. */
export function ndjson(job: (emit: (e: ProgressEvent) => void) => Promise<unknown>): Response {
  const enc = new TextEncoder();
  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      let open = true;
      const emit = (e: ProgressEvent) => {
        if (!open) return;
        try {
          controller.enqueue(enc.encode(JSON.stringify(e) + "\n"));
        } catch {
          open = false;
        }
      };
      job(emit)
        .catch((e: unknown) => emit({ type: "fatal", message: e instanceof Error ? e.message : String(e) }))
        .finally(() => {
          if (open) controller.close();
          open = false;
        });
    },
  });
  return new Response(stream, {
    headers: { "content-type": "application/x-ndjson; charset=utf-8", "cache-control": "no-store" },
  });
}
