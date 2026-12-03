import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { db } from "@/lib/db";
import { ENTITY_META } from "@/lib/entities/meta";
import { json } from "@/lib/engine/http";
import { aiEnabled } from "@/lib/ai/client";
import { fetchPlatformSchema } from "@/lib/platform-schema";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const sha = (s: string | Buffer) => createHash("sha256").update(s).digest("hex");

async function hashFile(file: string): Promise<string | null> {
  try {
    return sha(await readFile(file));
  } catch {
    return null;
  }
}

// One shared in-flight fetch, reused for 5 min, so page loads don't each hit GitHub.
let platform: { at: number; hash: Promise<string | null> } | null = null;
function platformHash(): Promise<string | null> {
  if (!platform || Date.now() - platform.at > 5 * 60_000) {
    platform = { at: Date.now(), hash: fetchPlatformSchema().then(sha, () => null) };
  }
  return platform.hash;
}

export async function GET() {
  const [companies, schemaHash, platformSchemaHash] = await Promise.all([
    db.company.findMany({ select: { id: true, name: true }, orderBy: { name: "asc" } }),
    hashFile(path.join(process.cwd(), "prisma/schema.prisma")),
    platformHash(),
  ]);
  return json({ entities: ENTITY_META, companies, schemaHash, platformSchemaHash, aiEnabled: aiEnabled() });
}
