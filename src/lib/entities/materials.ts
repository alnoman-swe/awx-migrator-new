import type { Prisma } from "@prisma/client";
import type { EntityDef } from "@/lib/types";
import { materialsFields, materialsInfo, materialsValidateRow } from "./fields/materials";
import { linkTags } from "./labor";
import { findOrCreateCategory, findOrCreateVendor } from "./lookups";
import { cellNum, cellStr, importCatalog, selectKeys } from "./services";

type MaterialData = Pick<
  Prisma.MaterialUncheckedCreateInput,
  "name" | "vendorId" | "categoryId" | "notes" | "quantity" | "cost" | "sell" | "discount"
>;

const catalogOnly = { invoiceId: null, invoiceItemId: null, invoiceTemplateId: null };

export const materialsEntity: EntityDef = {
  ...materialsInfo,
  fields: materialsFields,
  validateRow: materialsValidateRow,
  importBatch: (ctx, rows) =>
    importCatalog<MaterialData>(ctx, rows, {
      entity: "materials",
      model: "Material",
      defaults: { quantity: 1, cost: 0, sell: 0, discount: 0 },
      build: async (c, { data, index }) => ({
        name: cellStr(data, "name") ?? "",
        vendorId: await findOrCreateVendor(c, cellStr(data, "vendor")),
        categoryId: await findOrCreateCategory(c, cellStr(data, "category")),
        notes: cellStr(data, "notes"),
        quantity: cellNum(data, "quantity", index),
        cost: cellNum(data, "cost", index),
        sell: cellNum(data, "sell", index),
        discount: cellNum(data, "discount", index),
      }),
      exists: async (c, id) =>
        !!(await c.tx.material.findFirst({ where: { id, companyId: c.companyId, ...catalogOnly }, select: { id: true } })),
      findByName: async (c, name) =>
        (
          await c.tx.material.findFirst({
            where: { companyId: c.companyId, ...catalogOnly, name: { equals: name, mode: "insensitive" } },
            select: { id: true },
            orderBy: { id: "asc" },
          })
        )?.id ?? null,
      snapshot: (c, id, keys) => c.tx.material.findUniqueOrThrow({ where: { id }, select: selectKeys(keys) }),
      create: async (c, d) => (await c.tx.material.create({ data: { ...d, companyId: c.companyId }, select: { id: true } })).id,
      update: async (c, id, d) => {
        await c.tx.material.update({ where: { id }, data: d });
      },
      afterCreate: (c, id, row) =>
        linkTags(c, row, (tagIds) => c.tx.materialTag.createMany({ data: tagIds.map((tagId) => ({ materialId: id, tagId })) })),
    }),
};
