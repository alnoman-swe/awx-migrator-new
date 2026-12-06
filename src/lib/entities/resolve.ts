import { RowError, type ImportContext, type MappedRow } from "@/lib/types";

export function digitsOnly(s: string | null): string {
  return (s ?? "").replace(/\D/g, "");
}

const last10 = (s: string | null) => digitsOnly(s).slice(-10);
const str = (v: string | null | undefined) => (v ?? "").trim();

type ClientRef = {
  legacyId?: string | null;
  email?: string | null;
  phone?: string | null;
  name?: string | null;
};

export async function findClientId(ctx: ImportContext, ref: ClientRef): Promise<number | null> {
  const legacy = str(ref.legacyId);
  if (legacy) {
    const id = ctx.idMap.get("clients", legacy);
    // Never trust the id map alone: the id must belong to this company.
    if (id !== undefined && (await ctx.tx.client.findFirst({ where: { id: Number(id), companyId: ctx.companyId }, select: { id: true } }))) {
      return Number(id);
    }
  }
  const email = str(ref.email);
  if (email) {
    const c = await ctx.tx.client.findFirst({
      where: { companyId: ctx.companyId, email: { equals: email, mode: "insensitive" } },
      select: { id: true },
      orderBy: { id: "asc" },
    });
    if (c) return c.id;
  }
  const phone = last10(ref.phone ?? null);
  if (phone.length >= 7) {
    const rows = await ctx.tx.$queryRaw<{ id: number }[]>`
      SELECT id FROM "Client" WHERE company_id = ${ctx.companyId}
      AND right(regexp_replace(coalesce(mobile, ''), '\D', '', 'g'), 10) = ${phone}
      ORDER BY id LIMIT 1`;
    if (rows[0]) return rows[0].id;
  }
  const name = str(ref.name).toLowerCase().replace(/\s+/g, " ");
  if (name) {
    const rows = await ctx.tx.$queryRaw<{ id: number }[]>`
      SELECT id FROM "Client" WHERE company_id = ${ctx.companyId}
      AND lower(trim(first_name || ' ' || coalesce(last_name, ''))) = ${name}
      ORDER BY id LIMIT 1`;
    if (rows[0]) return rows[0].id;
  }
  return null;
}

const describe = (ref: ClientRef) =>
  Object.entries(ref)
    .filter(([, v]) => str(v))
    .map(([k, v]) => `${k}=${str(v)}`)
    .join(", ");

export async function resolveClient(
  ctx: ImportContext,
  ref: ClientRef,
  index: number,
  field: string,
): Promise<number> {
  const id = await findClientId(ctx, ref);
  if (id !== null) return id;
  const d = describe(ref);
  throw new RowError(
    index,
    d ? `No client found for ${d}. Import clients first or fix the reference.` : "Client reference is required",
    field,
  );
}

export async function resolveClientOptional(
  ctx: ImportContext,
  ref: ClientRef,
  index: number,
  field: string,
): Promise<number | null> {
  if (!describe(ref)) return null;
  return resolveClient(ctx, ref, index, field);
}

export async function resolveVehicle(
  ctx: ImportContext,
  ref: { legacyId?: string | null; vin?: string | null; clientId?: number | null },
  index: number,
  field: string,
): Promise<number | null> {
  // A found vehicle must not belong to a different client than the row's own client.
  const ensure = (v: { id: number; clientId: number | null }, by: string) => {
    if (ref.clientId && v.clientId && v.clientId !== ref.clientId)
      throw new RowError(index, `Vehicle ${by} belongs to client #${v.clientId}, not this row's client #${ref.clientId}`, field);
    return v.id;
  };
  const legacy = str(ref.legacyId);
  if (legacy) {
    const id = ctx.idMap.get("vehicles", legacy);
    const v = id === undefined ? null : await ctx.tx.vehicle.findFirst({ where: { id: Number(id), companyId: ctx.companyId }, select: { id: true, clientId: true } });
    if (v) return ensure(v, `legacy id ${legacy}`);
  }
  const vin = str(ref.vin).toUpperCase();
  if (vin) {
    const v = await ctx.tx.vehicle.findFirst({
      where: { companyId: ctx.companyId, vin: { equals: vin, mode: "insensitive" } },
      select: { id: true, clientId: true },
      orderBy: { id: "asc" },
    });
    if (v) return ensure(v, `VIN ${vin}`);
  }
  if (!legacy && !vin) return null;
  throw new RowError(
    index,
    `No vehicle found for ${legacy ? `legacy id ${legacy}` : ""}${legacy && vin ? ", " : ""}${vin ? `VIN ${vin}` : ""}. Import vehicles first.`,
    field,
  );
}

export async function resolveInvoice(
  ctx: ImportContext,
  ref: { legacyId?: string | null },
  index: number,
  field: string,
): Promise<string> {
  const legacy = str(ref.legacyId);
  if (!legacy) throw new RowError(index, "Invoice reference is required", field);
  const mapped = ctx.idMap.get("invoices", legacy);
  for (const id of mapped === undefined ? [legacy] : [String(mapped), legacy]) {
    const inv = await ctx.tx.invoice.findFirst({ where: { companyId: ctx.companyId, id }, select: { id: true } });
    if (inv) return inv.id;
  }
  throw new RowError(index, `No invoice found for ${legacy}. Import invoices first.`, field);
}

export function cell(row: MappedRow, key: string): string | null {
  const v = row[key];
  if (v === null || v === undefined) return null;
  const s = String(v).trim();
  return s || null;
}

export function cellDate(row: MappedRow, key: string): Date | undefined {
  const s = cell(row, key);
  if (!s) return undefined;
  const d = new Date(s);
  return Number.isNaN(d.getTime()) ? undefined : d;
}

export function cellBool(row: MappedRow, key: string): boolean | undefined {
  const v = row[key];
  if (typeof v === "boolean") return v;
  const s = cell(row, key)?.toLowerCase();
  if (!s) return undefined;
  return ["true", "yes", "y", "1", "x"].includes(s);
}

export function normalizePhone(phone: string | null): string | null {
  const t = (phone ?? "").trim();
  if (!t) return null;
  if (t.startsWith("+")) return t.replace(/[^\d+]/g, "");
  const d = digitsOnly(t);
  if (d.length === 11 && d.startsWith("1")) return d.slice(1);
  return d || t;
}

export function definedOnly<T extends Record<string, unknown>>(o: T): { [K in keyof T]?: NonNullable<T[K]> } {
  return Object.fromEntries(Object.entries(o).filter(([, v]) => v !== null && v !== undefined)) as { [K in keyof T]?: NonNullable<T[K]> };
}

export function pick(o: Record<string, unknown>, keys: string[]): Record<string, unknown> {
  return Object.fromEntries(keys.map((k) => [k, o[k] ?? null]));
}
