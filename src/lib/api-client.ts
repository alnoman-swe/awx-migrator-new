import type {
  CellError,
  ColumnMapping,
  DuplicateStrategy,
  EntityKey,
  EntityMeta,
  ErrorPolicy,
  IndexedRow,
  MappedRow,
  MappingTemplate,
  ProgressEvent,
  RawRow,
  RunRecord,
} from "@/lib/types";

export interface Meta {
  entities: EntityMeta[];
  companies: { id: number; name: string }[];
  schemaHash: string;
  platformSchemaHash: string | null;
  aiEnabled: boolean;
}

export type RunSummary = Omit<RunRecord, "journal" | "errors"> &
  Partial<Pick<RunRecord, "journal" | "errors">>;

export interface RollbackResult {
  run?: RunRecord;
  deleted?: number;
  restored?: number;
  [k: string]: unknown;
}

export interface AiFix {
  index: number;
  field: string;
  value: string | number | boolean | null;
  reason: string;
}

async function errorFrom(res: Response): Promise<Error> {
  const text = await res.text().catch(() => "");
  try {
    const body = JSON.parse(text) as { error?: unknown };
    if (body.error) return new Error(String(body.error));
  } catch {}
  return new Error(text.trim() || `${res.status} ${res.statusText}`);
}

/** Absolute URL without userinfo, so pages opened as http://user:pass@host still work. */
const abs = (url: string) => (typeof window === "undefined" ? url : new URL(url, window.location.origin).href);

async function request<T>(url: string, init?: RequestInit & { json?: unknown }): Promise<T> {
  const { json, ...rest } = init ?? {};
  const res = await fetch(abs(url), {
    cache: "no-store",
    ...rest,
    headers: json !== undefined ? { "content-type": "application/json", ...rest.headers } : rest.headers,
    body: json !== undefined ? JSON.stringify(json) : rest.body,
  });
  if (!res.ok) throw await errorFrom(res);
  return (await res.json()) as T;
}

function unwrap<T>(body: unknown, key: string): T {
  if (body && typeof body === "object" && !Array.isArray(body) && key in body) {
    return (body as Record<string, T>)[key];
  }
  return body as T;
}

export const getMeta = () => request<Meta>("/api/meta");

export const validate = (entity: EntityKey, rows: IndexedRow[]) =>
  request<{ errors: CellError[] }>("/api/validate", { method: "POST", json: { entity, rows } });

export const listRuns = async () => unwrap<RunSummary[]>(await request("/api/runs"), "runs");

export const getRun = async (id: string) =>
  unwrap<RunRecord>(await request(`/api/runs/${encodeURIComponent(id)}`), "run");

export const rollbackRun = (id: string) =>
  request<RollbackResult>(`/api/runs/${encodeURIComponent(id)}/rollback`, { method: "POST" });

export const listTemplates = async (entity: EntityKey) =>
  unwrap<MappingTemplate[]>(
    await request(`/api/templates?entity=${encodeURIComponent(entity)}`),
    "templates",
  );

export const saveTemplate = (t: { entity: EntityKey; name: string; mappings: ColumnMapping[] }) =>
  request<MappingTemplate>(`/api/templates?entity=${encodeURIComponent(t.entity)}`, {
    method: "POST",
    json: t,
  });

export const deleteTemplate = (entity: EntityKey, name: string) =>
  request<{ ok: boolean }>(
    `/api/templates?entity=${encodeURIComponent(entity)}&name=${encodeURIComponent(name)}`,
    { method: "DELETE" },
  );

export const aiMap = (entity: EntityKey, headers: string[], sample: RawRow[]) =>
  request<{ mappings: ColumnMapping[]; notes: string[] }>("/api/ai/map", {
    method: "POST",
    json: { entity, headers, sample: sample.slice(0, 8) },
  });

export const aiFix = (
  entity: EntityKey,
  rows: { index: number; data: MappedRow; errors: CellError[] }[],
) =>
  request<{ fixes: AiFix[] }>("/api/ai/fix", {
    method: "POST",
    json: { entity, rows: rows.slice(0, 50) },
  });

export interface DryRunBody {
  entity: EntityKey;
  companyId: number;
  strategy: DuplicateStrategy;
  rows: IndexedRow[];
}

export interface CommitBody extends DryRunBody {
  policy: ErrorPolicy;
  fileName: string;
}

export async function streamNdjson(
  url: string,
  body: unknown,
  onEvent: (e: ProgressEvent) => void,
  signal?: AbortSignal,
): Promise<void> {
  const res = await fetch(abs(url), {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
    signal,
  });
  if (!res.ok) throw await errorFrom(res);
  if (!res.body) throw new Error("Empty response stream");

  const reader = res.body.pipeThrough(new TextDecoderStream()).getReader();
  let buf = "";
  const flush = (line: string) => {
    const s = line.trim();
    if (s) onEvent(JSON.parse(s) as ProgressEvent);
  };
  for (;;) {
    const { value, done } = await reader.read();
    if (done) break;
    buf += value;
    const lines = buf.split("\n");
    buf = lines.pop() ?? "";
    lines.forEach(flush);
  }
  flush(buf);
}

export const dryRun = (body: DryRunBody, onEvent: (e: ProgressEvent) => void, signal?: AbortSignal) =>
  streamNdjson("/api/dry-run", body, onEvent, signal);

export const commit = (body: CommitBody, onEvent: (e: ProgressEvent) => void, signal?: AbortSignal) =>
  streamNdjson("/api/commit", body, onEvent, signal);
