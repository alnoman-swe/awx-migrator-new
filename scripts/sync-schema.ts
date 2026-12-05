import "dotenv/config";
import { execSync } from "node:child_process";
import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import { fetchPlatformSchema, platformBranch, platformRepo } from "@/lib/platform-schema";

const FILE = "prisma/schema.prisma";

async function main() {
  console.log(`schema:sync: ${platformRepo().replace(/\/\/[^@/]+@/, "//***@")} @ ${platformBranch()}`);
  mkdirSync("prisma", { recursive: true });
  try {
    writeFileSync(FILE, await fetchPlatformSchema());
  } catch (e) {
    if (!existsSync(FILE)) throw e;
    console.warn(`\n!! schema:sync: fetch FAILED, keeping the existing (possibly stale) schema:\n${e instanceof Error ? e.message : e}\n`);
  }
  execSync("npx prisma generate", { stdio: "inherit" });

  // Apply to the throwaway test DB only. Never the real platform DB: the platform owns its migrations.
  if (process.env.DATABASE_URL?.includes("localhost:55432")) {
    try {
      execSync("npx prisma db push --accept-data-loss", { stdio: "inherit" });
    } catch {
      console.warn("schema:sync: test DB not reachable, skipped push (npm run testdb:up)");
    }
  }
}

main().catch((e: unknown) => {
  console.error(e instanceof Error ? e.message : e);
  process.exitCode = 1;
});
