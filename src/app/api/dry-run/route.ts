import { z } from "zod";
import { entitySchema, ndjson, parseBody, rowsSchema, strategySchema } from "@/lib/engine/http";
import { runImport } from "@/lib/engine/run";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 800;

const schema = z.object({
  entity: entitySchema,
  companyId: z.number().int().positive(),
  strategy: strategySchema,
  rows: rowsSchema,
});

export async function POST(req: Request) {
  const body = await parseBody(req, schema);
  if ("error" in body) return body.error;
  const b = body.data;
  return ndjson((onEvent) =>
    runImport({ ...b, policy: "skip-bad-rows", dryRun: true, fileName: "dry-run", onEvent }),
  );
}
