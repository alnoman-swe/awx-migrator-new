import type { ImportContext } from "@/lib/types";

type TagType = "GENERAL" | "SALES" | "CLIENT" | "INVENTORY";

async function memo(
  ctx: ImportContext,
  key: string,
  fn: () => Promise<number>,
): Promise<number> {
  const hit = ctx.cache.get(key);
  if (typeof hit === "number") return hit;
  const id = await fn();
  ctx.cache.set(key, id);
  return id;
}

const clean = (name: string | null) => (name ?? "").trim();
const ci = (name: string) => ({ equals: name, mode: "insensitive" as const });

export async function findOrCreateCategory(ctx: ImportContext, name: string | null) {
  const n = clean(name);
  if (!n) return null;
  return memo(ctx, `category:${n.toLowerCase()}`, async () => {
    const found = await ctx.tx.category.findFirst({
      where: { companyId: ctx.companyId, name: ci(n) },
      select: { id: true },
    });
    if (found) return found.id;
    const { id } = await ctx.tx.category.create({ data: { name: n, companyId: ctx.companyId } });
    ctx.journal.created("Category", id);
    return id;
  });
}

export async function findOrCreateTag(ctx: ImportContext, name: string | null, type: TagType) {
  const n = clean(name);
  if (!n) return null;
  return memo(ctx, `tag:${type}:${n.toLowerCase()}`, async () => {
    const found = await ctx.tx.tag.findFirst({
      where: { companyId: ctx.companyId, type, name: ci(n) },
      select: { id: true },
    });
    if (found) return found.id;
    const { id } = await ctx.tx.tag.create({
      data: { name: n, type, textColor: "#000000", bgColor: "#e5e7eb", companyId: ctx.companyId },
    });
    ctx.journal.created("Tag", id);
    return id;
  });
}

export async function findOrCreateSource(ctx: ImportContext, name: string | null) {
  const n = clean(name);
  if (!n) return null;
  return memo(ctx, `source:${n.toLowerCase()}`, async () => {
    const found = await ctx.tx.source.findFirst({
      where: { companyId: ctx.companyId, name: ci(n) },
      select: { id: true },
    });
    if (found) return found.id;
    const { id } = await ctx.tx.source.create({ data: { name: n, companyId: ctx.companyId } });
    ctx.journal.created("Source", id);
    return id;
  });
}

export async function findOrCreateVehicleColor(ctx: ImportContext, name: string | null) {
  const n = clean(name);
  if (!n) return null;
  return memo(ctx, `color:${n.toLowerCase()}`, async () => {
    const found = await ctx.tx.vehicleColor.findFirst({
      where: { companyId: ctx.companyId, name: ci(n) },
      select: { id: true },
    });
    if (found) return found.id;
    const { id } = await ctx.tx.vehicleColor.create({ data: { name: n, companyId: ctx.companyId } });
    ctx.journal.created("VehicleColor", id);
    return id;
  });
}

export async function findOrCreateStatus(ctx: ImportContext, name: string | null) {
  const n = clean(name);
  if (!n) return null;
  return memo(ctx, `status:${n.toLowerCase()}`, async () => {
    const found = await ctx.tx.status.findFirst({
      where: { companyId: ctx.companyId, name: ci(n) },
      select: { id: true },
    });
    if (found) return found.id;
    const { id } = await ctx.tx.status.create({
      data: { name: n, textColor: "black", bgColor: "white", companyId: ctx.companyId },
    });
    ctx.journal.created("Status", id);
    return id;
  });
}

export async function findOrCreateVendor(ctx: ImportContext, name: string | null) {
  const n = clean(name);
  if (!n) return null;
  return memo(ctx, `vendor:${n.toLowerCase()}`, async () => {
    const found = await ctx.tx.vendor.findFirst({
      where: { companyId: ctx.companyId, companyName: ci(n) },
      select: { id: true },
    });
    if (found) return found.id;
    const { id } = await ctx.tx.vendor.create({ data: { companyName: n, companyId: ctx.companyId } });
    ctx.journal.created("Vendor", id);
    return id;
  });
}

export async function findColumn(
  ctx: ImportContext,
  title: string | null,
  type: "sales" | "shop",
): Promise<number | null> {
  const n = clean(title);
  const key = `column:${type}:${n.toLowerCase()}`;
  if (ctx.cache.has(key)) return ctx.cache.get(key) as number | null;
  const byTitle = n
    ? await ctx.tx.column.findFirst({
        where: { companyId: ctx.companyId, type, title: ci(n) },
        select: { id: true },
      })
    : null;
  const col =
    byTitle ??
    (await ctx.tx.column.findFirst({
      where: { companyId: ctx.companyId, type },
      orderBy: { order: "asc" },
      select: { id: true },
    }));
  const id = col?.id ?? null;
  ctx.cache.set(key, id);
  return id;
}
