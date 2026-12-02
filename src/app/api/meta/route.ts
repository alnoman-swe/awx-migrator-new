import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { db } from "@/lib/db";
import { ENTITY_META } from "@/lib/entities/meta";
import { json } from "@/lib/engine/http";
import { aiEnabled } from "@/lib/ai/client";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

async function hashFile(file: string): Promise<string | null> {
  try {
    return createHash("sha256").update(await readFile(file)).digest("hex");
  } catch {
    return null;
  }
}

export async function GET() {
  const platformDir = process.env.PLATFORM_DIR ?? "../awx-platform";
  const [companies, schemaHash, platformSchemaHash] = await Promise.all([
    db.company.findMany({ select: { id: true, name: true }, orderBy: { name: "asc" } }),
    hashFile(path.join(process.cwd(), "prisma/schema.prisma")),
    hashFile(path.resolve(process.cwd(), platformDir, "prisma/schema.prisma")),
  ]);
  return json({ entities: ENTITY_META, companies, schemaHash, platformSchemaHash, aiEnabled: aiEnabled() });
}
