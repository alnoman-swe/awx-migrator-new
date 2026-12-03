import { execFile } from "node:child_process";
import { mkdir } from "node:fs/promises";
import path from "node:path";
import { promisify } from "node:util";

const run = promisify(execFile);
const cache = path.join(process.cwd(), ".migrator-data", "platform.git");
const git = (...args: string[]) => run("git", ["-C", cache, ...args], { maxBuffer: 64 << 20 });

export const platformRepo = () => process.env.PLATFORM_REPO ?? "git@github.com:autoworx-team/autoworx-platform.git";
export const platformBranch = () => process.env.PLATFORM_BRANCH ?? "main";

/** prisma/schema.prisma from the platform repo's branch, via a shallow blobless bare cache (one file downloaded). */
export async function fetchPlatformSchema(): Promise<string> {
  await mkdir(cache, { recursive: true });
  await run("git", ["init", "-q", "--bare", cache]);
  await git("config", "remote.origin.url", platformRepo());
  await git("fetch", "-q", "--depth", "1", "--filter=blob:none", "origin", platformBranch());
  return (await git("show", "FETCH_HEAD:prisma/schema.prisma")).stdout;
}
