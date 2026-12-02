import { z } from "zod";
import { ENTITY_META, ROW_VALIDATORS } from "@/lib/entities/meta";
import { entitySchema, json, parseBody, rowsSchema } from "@/lib/engine/http";
import { validateRows } from "@/lib/validate";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const schema = z.object({ entity: entitySchema, rows: rowsSchema });

export async function POST(req: Request) {
  const body = await parseBody(req, schema);
  if ("error" in body) return body.error;
  const { entity, rows } = body.data;
  const meta = ENTITY_META.find((m) => m.key === entity);
  if (!meta) return json({ error: `Unknown entity ${entity}` }, 400);
  return json({ errors: validateRows(meta, rows, ROW_VALIDATORS[entity]) });
}
