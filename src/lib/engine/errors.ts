import { Prisma } from "@prisma/client";

interface AdapterCause {
  originalMessage?: string;
  kind?: string;
  constraint?: { fields?: string[]; index?: string };
}

export interface FriendlyError {
  message: string;
  field?: string;
  fatal?: boolean;
}

const lastLine = (s: string) =>
  s
    .split("\n")
    .map((l) => l.trim())
    .filter(Boolean)
    .pop() ?? s;

export function translateError(e: unknown): FriendlyError {
  if (e instanceof Prisma.PrismaClientKnownRequestError) {
    const meta = (e.meta ?? {}) as {
      modelName?: string;
      target?: string[] | string;
      field_name?: string;
      column_name?: string;
      driverAdapterError?: { cause?: AdapterCause };
    };
    const cause = meta.driverAdapterError?.cause ?? {};
    const on = meta.modelName ? ` on ${meta.modelName}` : "";
    const fields = cause.constraint?.fields ?? (Array.isArray(meta.target) ? meta.target : undefined);
    const field = fields?.[0] ?? meta.column_name ?? meta.field_name;
    const pg = cause.originalMessage ? ` (${cause.originalMessage})` : "";
    switch (e.code) {
      case "P2000":
        return { message: `Value too long for a column${on}${pg}`, field };
      case "P2002":
        return {
          message: `Duplicate value${on}: a record with the same ${fields?.join(", ") ?? "unique key"} already exists`,
          field,
        };
      case "P2003":
        return {
          message: `Referenced record not found${on} (${cause.constraint?.index ?? meta.field_name ?? "foreign key"})`,
          field,
        };
      case "P2020":
      case "P2010":
        if (cause.kind === "ValueOutOfRange" || e.code === "P2020")
          return { message: `Number out of range for the database column${on}${pg}`, field };
        break;
      case "P2025":
        return { message: `Record not found${on}: ${lastLine(e.message)}`, field };
      case "P2028":
        return { message: "Transaction timed out; try a smaller batch", fatal: false };
    }
    if (e.code.startsWith("P1")) return { message: `Database unavailable: ${lastLine(e.message)}`, fatal: true };
    return { message: `${e.code}${on}: ${cause.originalMessage ?? lastLine(e.message)}`, field };
  }
  if (e instanceof Prisma.PrismaClientValidationError) {
    return { message: `Invalid data for the database: ${lastLine(e.message)}` };
  }
  if (e instanceof Prisma.PrismaClientInitializationError || e instanceof Prisma.PrismaClientRustPanicError) {
    return { message: `Database unavailable: ${lastLine(e.message)}`, fatal: true };
  }
  const msg = e instanceof Error ? e.message : String(e);
  if (/numeric field overflow/i.test(msg)) return { message: "Number too large for the database column" };
  return { message: lastLine(msg) };
}
