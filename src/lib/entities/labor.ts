import type { Prisma } from "@prisma/client";
import type { EntityDef, ImportContext, IndexedRow } from "@/lib/types";
import { laborFields, laborInfo, laborValidateRow } from "./fields/labor";
import { findOrCreateCategory, findOrCreateTag } from "./lookups";
import { cellBool, cellList, cellNum, cellStr, importCatalog, selectKeys } from "./services";

type LaborData = Pick<
  Prisma.LaborUncheckedCreateInput,
  "name" | "categoryId" | "notes" | "hours" | "charge" | "discount" | "cannedLabor"
>;

export async function linkTags(
  ctx: ImportContext,
  row: IndexedRow,
  link: (tagIds: number[]) => Promise<unknown>,
): Promise<void> {
  const ids: number[] = [];
  for (const name of cellList(row.data, "tags")) {
    const id = await findOrCreateTag(ctx, name, "GENERAL");
    if (id !== null && !ids.includes(id)) ids.push(id);
  }
  if (ids.length) await link(ids);
}

export const laborEntity: EntityDef = {
  ...laborInfo,
  fields: laborFields,
  validateRow: laborValidateRow,
  importBatch: (ctx, rows) =>
    importCatalog<LaborData>(ctx, rows, {
      entity: "labor",
      model: "Labor",
      defaults: { hours: 0, charge: 0, discount: 0, cannedLabor: true },
      build: async (c, { data, index }) => ({
        name: cellStr(data, "name") ?? "",
        categoryId: await findOrCreateCategory(c, cellStr(data, "category")),
        notes: cellStr(data, "notes"),
        hours: cellNum(data, "hours", index),
        charge: cellNum(data, "charge", index),
        discount: cellNum(data, "discount", index),
        cannedLabor: cellBool(data, "cannedLabor"),
      }),
      exists: async (c, id) => !!(await c.tx.labor.findFirst({ where: { id, companyId: c.companyId }, select: { id: true } })),
      findByName: async (c, name) =>
        (
          await c.tx.labor.findFirst({
            where: { companyId: c.companyId, cannedLabor: true, name: { equals: name, mode: "insensitive" } },
            select: { id: true },
            orderBy: { id: "asc" },
          })
        )?.id ?? null,
      snapshot: (c, id, keys) => c.tx.labor.findUniqueOrThrow({ where: { id }, select: selectKeys(keys) }),
      create: async (c, d) => (await c.tx.labor.create({ data: { ...d, companyId: c.companyId }, select: { id: true } })).id,
      update: async (c, id, d) => {
        await c.tx.labor.update({ where: { id }, data: d });
      },
      afterCreate: (c, id, row) =>
        linkTags(c, row, (tagIds) => c.tx.laborTag.createMany({ data: tagIds.map((tagId) => ({ laborId: id, tagId })) })),
    }),
};
