import { entitySchema, json, parseBody, templateSchema } from "@/lib/engine/http";
import { deleteTemplate, listTemplates, saveTemplate } from "@/lib/engine/store";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const badRequest = (e: unknown) => json({ error: e instanceof Error ? e.message : String(e) }, 400);

export async function GET(req: Request) {
  const entity = entitySchema.safeParse(new URL(req.url).searchParams.get("entity"));
  if (!entity.success) return json({ error: "entity query param required" }, 400);
  return json({ templates: await listTemplates(entity.data) });
}

export async function POST(req: Request) {
  const body = await parseBody(req, templateSchema);
  if ("error" in body) return body.error;
  try {
    const template = { ...body.data, updatedAt: new Date().toISOString() };
    await saveTemplate(template);
    return json({ template });
  } catch (e) {
    return badRequest(e);
  }
}

export async function DELETE(req: Request) {
  const q = new URL(req.url).searchParams;
  const entity = entitySchema.safeParse(q.get("entity"));
  const name = q.get("name");
  if (!entity.success || !name) return json({ error: "entity and name query params required" }, 400);
  try {
    return json({ deleted: await deleteTemplate(entity.data, name) });
  } catch (e) {
    return badRequest(e);
  }
}
