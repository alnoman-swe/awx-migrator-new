import { promises as fs } from "node:fs";
import path from "node:path";
import { randomUUID } from "node:crypto";
import type { EntityKey, MappingTemplate, RunRecord } from "@/lib/types";

export type IdValue = string | number;
export type IdMapFile = Partial<Record<EntityKey, Record<string, IdValue>>>;
export type IdMapChange = [entity: EntityKey, legacyId: string, id: IdValue, prev: IdValue | null];

export interface StoredRun extends RunRecord {
  idMapChanges?: IdMapChange[];
  policy?: string;
  rolledBackAt?: string;
  notes?: string[];
}

export const dataDir = () => process.env.MIGRATOR_DATA_DIR ?? path.join(process.cwd(), ".migrator-data");

export function safeName(name: string): string {
  if (!/^[A-Za-z0-9][A-Za-z0-9._ -]{0,99}$/.test(name) || name.includes("..")) {
    throw new Error(`Invalid name: ${JSON.stringify(name)}`);
  }
  return name;
}

async function readJson<T>(file: string, fallback: T): Promise<T> {
  try {
    return JSON.parse(await fs.readFile(file, "utf8")) as T;
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code === "ENOENT") return fallback;
    throw e;
  }
}

async function writeJson(file: string, data: unknown): Promise<void> {
  await fs.mkdir(path.dirname(file), { recursive: true });
  const tmp = `${file}.${randomUUID()}.tmp`;
  await fs.writeFile(tmp, JSON.stringify(data, null, 1));
  await fs.rename(tmp, file);
}

const chains = new Map<string, Promise<unknown>>();
function serialized<T>(key: string, fn: () => Promise<T>): Promise<T> {
  const next = (chains.get(key) ?? Promise.resolve()).then(fn, fn);
  chains.set(key, next.catch(() => undefined));
  return next;
}

const runFile = (id: string) => path.join(dataDir(), "runs", `${safeName(id)}.json`);
const idMapFile = (companyId: number) => path.join(dataDir(), "idmap", `${Math.trunc(companyId)}.json`);
const templateFile = (entity: EntityKey, name: string) =>
  path.join(dataDir(), "templates", safeName(entity), `${safeName(name)}.json`);

export const getRun = (id: string) => readJson<StoredRun | null>(runFile(id), null);
export const saveRun = (run: StoredRun) => serialized(`run:${run.id}`, () => writeJson(runFile(run.id), run));

export async function listRuns(): Promise<Omit<StoredRun, "journal" | "idMapChanges">[]> {
  const dir = path.join(dataDir(), "runs");
  const files = await fs.readdir(dir).catch(() => [] as string[]);
  const runs = await Promise.all(
    files.filter((f) => f.endsWith(".json")).map((f) => readJson<StoredRun | null>(path.join(dir, f), null)),
  );
  return runs
    .filter((r): r is StoredRun => !!r)
    .map(({ journal: _j, idMapChanges: _i, ...rest }) => ({ ...rest, errors: rest.errors.slice(0, 20) }))
    .sort((a, b) => b.startedAt.localeCompare(a.startedAt));
}

export const loadIdMap = (companyId: number) => readJson<IdMapFile>(idMapFile(companyId), {});

export function updateIdMap(companyId: number, fn: (m: IdMapFile) => void): Promise<void> {
  return serialized(`idmap:${companyId}`, async () => {
    const m = await loadIdMap(companyId);
    fn(m);
    await writeJson(idMapFile(companyId), m);
  });
}

export async function listTemplates(entity: EntityKey): Promise<MappingTemplate[]> {
  const dir = path.join(dataDir(), "templates", safeName(entity));
  const files = await fs.readdir(dir).catch(() => [] as string[]);
  const all = await Promise.all(
    files.filter((f) => f.endsWith(".json")).map((f) => readJson<MappingTemplate | null>(path.join(dir, f), null)),
  );
  return all.filter((t): t is MappingTemplate => !!t).sort((a, b) => a.name.localeCompare(b.name));
}

export const getTemplate = (entity: EntityKey, name: string) =>
  readJson<MappingTemplate | null>(templateFile(entity, name), null);

export const saveTemplate = (t: MappingTemplate) => writeJson(templateFile(t.entity, t.name), t);

export async function deleteTemplate(entity: EntityKey, name: string): Promise<boolean> {
  try {
    await fs.unlink(templateFile(entity, name));
    return true;
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code === "ENOENT") return false;
    throw e;
  }
}
