import type { CellError, EntityKey, EntityMeta, FieldDef, MappedRow } from "@/lib/types";
import * as vendors from "./fields/vendors";
import * as clients from "./fields/clients";
import * as vehicles from "./fields/vehicles";
import * as leads from "./fields/leads";
import * as services from "./fields/services";
import * as labor from "./fields/labor";
import * as materials from "./fields/materials";
import * as invoices from "./fields/invoices";
import * as payments from "./fields/payments";

type Validator = (row: MappedRow) => Omit<CellError, "row">[];
type FieldModule = Record<string, unknown>;

const ORDER: [EntityKey, FieldModule][] = [
  ["vendors", vendors],
  ["clients", clients],
  ["vehicles", vehicles],
  ["leads", leads],
  ["services", services],
  ["labor", labor],
  ["materials", materials],
  ["invoices", invoices],
  ["payments", payments],
];

export const ENTITY_META: EntityMeta[] = ORDER.map(([key, m]) => ({
  ...(m[`${key}Info`] as Omit<EntityMeta, "fields">),
  fields: m[`${key}Fields`] as FieldDef[],
}));

export const ROW_VALIDATORS: Partial<Record<EntityKey, Validator>> = Object.fromEntries(
  ORDER.flatMap(([key, m]) => {
    const fn = m[`${key}ValidateRow`];
    return typeof fn === "function" ? [[key, fn as Validator]] : [];
  }),
);
