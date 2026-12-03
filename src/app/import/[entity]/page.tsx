import { notFound } from "next/navigation";
import type { EntityKey } from "@/lib/types";
import { ENTITY_META } from "@/lib/entities/meta";
import { ImportWizard } from "@/components/wizard/wizard";
import { DbTarget, isLocalDb } from "@/components/shell/db-target";

export default async function ImportPage({ params }: { params: Promise<{ entity: string }> }) {
  const { entity } = await params;
  if (!ENTITY_META.some((m) => m.key === entity)) notFound();
  return <ImportWizard entity={entity as EntityKey} dbTarget={{ node: <DbTarget />, local: isLocalDb() }} />;
}
