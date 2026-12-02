import { json } from "@/lib/engine/http";
import { listRuns } from "@/lib/engine/store";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  return json({ runs: await listRuns() });
}
