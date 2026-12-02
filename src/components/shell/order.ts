import type { EntityKey, EntityMeta } from "@/lib/types";

export interface OrderedEntity extends EntityMeta {
  step: number;
  tier: number;
}

export function orderEntities(entities: EntityMeta[]): OrderedEntity[] {
  const byKey = new Map(entities.map((e) => [e.key, e]));
  const tiers = new Map<EntityKey, number>();
  const tierOf = (key: EntityKey, seen: Set<EntityKey>): number => {
    const known = tiers.get(key);
    if (known !== undefined) return known;
    if (seen.has(key)) return 0;
    seen.add(key);
    const deps = byKey.get(key)?.dependsOn.filter((d) => byKey.has(d)) ?? [];
    const t = deps.length ? 1 + Math.max(...deps.map((d) => tierOf(d, seen))) : 0;
    tiers.set(key, t);
    return t;
  };
  return entities
    .map((e, i) => ({ e, i, tier: tierOf(e.key, new Set()) }))
    .sort((a, b) => a.tier - b.tier || a.i - b.i)
    .map(({ e, tier }, i) => ({ ...e, tier, step: i + 1 }));
}

export function groupByTier(entities: OrderedEntity[]): OrderedEntity[][] {
  const out: OrderedEntity[][] = [];
  for (const e of entities) (out[e.tier] ??= []).push(e);
  return out.filter(Boolean);
}
