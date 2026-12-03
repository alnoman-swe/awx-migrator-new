import { z } from "zod";
import { json, parseBody } from "@/lib/engine/http";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const XLSX_TYPE = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";
const schema = z.object({ url: z.string().max(2000) });

/** Downloads a Google Sheet (every tab) as XLSX. Only the sheet id is taken from the input, so no other host can be reached. */
export async function POST(req: Request) {
  const body = await parseBody(req, schema);
  if ("error" in body) return body.error;
  const id = body.data.url.match(/docs\.google\.com\/spreadsheets\/d\/([A-Za-z0-9_-]{20,})/)?.[1];
  if (!id) return json({ error: "That is not a Google Sheets link (expected docs.google.com/spreadsheets/d/…)" }, 400);

  const res = await fetch(`https://docs.google.com/spreadsheets/d/${id}/export?format=xlsx`, { redirect: "follow" });
  if (res.status === 404) return json({ error: "Sheet not found. Check the link." }, 404);
  if (!res.ok || !res.headers.get("content-type")?.startsWith(XLSX_TYPE)) {
    return json({ error: "Google did not return the sheet. Share it as \"Anyone with the link can view\", or download it as .xlsx and drop the file here." }, 403);
  }
  return new Response(res.body, { headers: { "content-type": XLSX_TYPE, "cache-control": "no-store" } });
}
