import type { ImportContext, IndexedRow } from "@/lib/types";
import { cellNum, cellStr } from "./services";
import { findOrCreateVendor } from "./lookups";

export interface LaborLine {
  name: string;
  hours: number;
  charge: number;
  discount: number;
}

export interface MaterialLine {
  name: string;
  quantity: number;
  cost: number;
  sell: number;
  discount: number;
  vendor: string | null;
}

export interface InvoiceLine {
  index: number;
  serviceRef: string | null;
  serviceName: string | null;
  serviceDescription: string | null;
  labor: LaborLine | null;
  material: MaterialLine | null;
}

export const cents = (v: number) => Math.round((v + Number.EPSILON) * 100) / 100;

export function parseLine({ index, data }: IndexedRow): InvoiceLine | null {
  const serviceName = cellStr(data, "serviceName");
  const hours = cellNum(data, "laborHours", index);
  const rate = cellNum(data, "laborRate", index);
  const laborName = cellStr(data, "laborName") ?? (hours !== null || rate !== null ? serviceName : null);
  const materialName = cellStr(data, "materialName");
  const discount = cellNum(data, "itemDiscount", index) ?? 0;
  const labor = laborName ? { name: laborName, hours: hours ?? (rate !== null ? 1 : 0), charge: rate ?? 0, discount } : null;
  const material = materialName
    ? {
        name: materialName,
        quantity: cellNum(data, "materialQty", index) ?? 1,
        cost: cellNum(data, "materialCost", index) ?? 0,
        sell: cellNum(data, "materialSell", index) ?? 0,
        discount: labor ? 0 : discount,
        vendor: cellStr(data, "materialVendor"),
      }
    : null;
  const serviceRef = cellStr(data, "serviceRef");
  if (!serviceName && !serviceRef && !labor && !material) return null;
  return { index, serviceRef, serviceName, serviceDescription: cellStr(data, "serviceDescription"), labor, material };
}

export interface Totals {
  materialSubtotal: number;
  laborTotal: number;
  subtotal: number;
  lineDiscount: number;
  cost: number;
}

/** Same arithmetic as the platform's estimateTotals (lib/estimate/estimateTotals.ts). */
export function lineTotals(lines: InvoiceLine[]): Totals {
  let materialSubtotal = 0;
  let laborTotal = 0;
  let lineDiscount = 0;
  let cost = 0;
  for (const l of lines) {
    if (l.material) {
      materialSubtotal += l.material.quantity * l.material.sell;
      lineDiscount += l.material.discount;
      cost += l.material.cost * l.material.quantity;
    }
    if (l.labor) {
      laborTotal += cents(l.labor.hours * l.labor.charge);
      lineDiscount += l.labor.discount;
      cost += l.labor.charge * l.labor.hours;
    }
  }
  return {
    materialSubtotal: cents(materialSubtotal),
    laborTotal: cents(laborTotal),
    subtotal: cents(materialSubtotal + laborTotal),
    lineDiscount: cents(lineDiscount),
    cost,
  };
}

async function serviceFor(ctx: ImportContext, line: InvoiceLine): Promise<{ id: number; description: string | null } | null> {
  if (line.serviceRef) {
    const mapped = ctx.idMap.get("services", line.serviceRef);
    if (mapped !== undefined) {
      const s = await ctx.tx.service.findFirst({
        where: { id: Number(mapped), companyId: ctx.companyId },
        select: { id: true, description: true },
      });
      if (s) return s;
    }
  }
  const name = line.serviceName;
  if (!name) return null;
  const key = `invoice-service:${name.toLowerCase()}`;
  const hit = ctx.cache.get(key) as { id: number; description: string | null } | undefined;
  if (hit) return hit;
  const found = await ctx.tx.service.findFirst({
    where: { companyId: ctx.companyId, name: { equals: name, mode: "insensitive" } },
    orderBy: [{ canned: "desc" }, { id: "asc" }],
    select: { id: true, description: true },
  });
  const svc =
    found ??
    (await ctx.tx.service.create({
      data: { name, description: line.serviceDescription, canned: false, companyId: ctx.companyId },
      select: { id: true, description: true },
    }));
  if (!found) ctx.journal.created("Service", svc.id);
  ctx.cache.set(key, svc);
  return svc;
}

interface ItemPlan {
  head: InvoiceLine;
  labor: LaborLine | null;
  materials: MaterialLine[];
}

const serviceKey = (l: InvoiceLine) => (l.serviceRef ?? l.serviceName)?.toLowerCase() ?? null;

/** Rows of the same service merge into one InvoiceItem (one labor, many parts), like the platform's editor. */
export function planItems(lines: InvoiceLine[]): ItemPlan[] {
  const items: ItemPlan[] = [];
  for (const l of lines) {
    const key = serviceKey(l);
    const prev = key ? [...items].reverse().find((i) => serviceKey(i.head) === key && !(i.labor && l.labor)) : undefined;
    if (!prev) {
      items.push({ head: l, labor: l.labor, materials: l.material ? [l.material] : [] });
      continue;
    }
    prev.labor ??= l.labor;
    if (l.material) prev.materials.push(l.material);
    if (!prev.head.serviceDescription && l.serviceDescription) prev.head = { ...prev.head, serviceDescription: l.serviceDescription };
  }
  return items;
}

/** Creates InvoiceItem + invoice-scoped Labor/Material rows like the platform's createInvoice. Returns serviceIndex. */
export async function createItems(ctx: ImportContext, invoiceId: string, lines: InvoiceLine[]): Promise<(number | null)[]> {
  const serviceIndex: (number | null)[] = [];
  for (const { head, labor: laborLine, materials } of planItems(lines)) {
    const service = await serviceFor(ctx, head);
    serviceIndex.push(service?.id ?? null);
    let laborId: number | undefined;
    if (laborLine) {
      const labor = await ctx.tx.labor.create({
        data: { ...laborLine, companyId: ctx.companyId },
        select: { id: true },
      });
      ctx.journal.created("Labor", labor.id);
      laborId = labor.id;
    }
    const item = await ctx.tx.invoiceItem.create({
      data: {
        invoiceId,
        serviceId: service?.id,
        laborId,
        serviceDesc: head.serviceDescription ?? service?.description ?? null,
      },
      select: { id: true },
    });
    ctx.journal.created("InvoiceItem", item.id);
    for (const { vendor, ...m } of materials) {
      const mat = await ctx.tx.material.create({
        data: {
          ...m,
          vendorId: await findOrCreateVendor(ctx, vendor),
          invoiceId,
          invoiceItemId: item.id,
          companyId: ctx.companyId,
        },
        select: { id: true },
      });
      ctx.journal.created("Material", mat.id);
    }
  }
  return serviceIndex;
}
