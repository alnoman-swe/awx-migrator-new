import { json } from "@/lib/engine/http";
import { rollbackRun } from "@/lib/engine/rollback";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 800;

export async function POST(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const result = await rollbackRun((await params).id);
    return json(result, result.ok ? 200 : 409);
  } catch (e) {
    return json({ ok: false, error: e instanceof Error ? e.message : String(e) }, 400);
  }
}
