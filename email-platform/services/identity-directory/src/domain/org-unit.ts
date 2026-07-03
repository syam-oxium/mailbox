import type { OrgUnitId } from '@email-platform/domain-core';

/**
 * Organizational Unit tree (Doc-1 §4.1). Settings inherit parent->child and can be overridden per
 * node; configuration groups (not modeled here yet) override OU settings when both target a user.
 */
export interface OrgUnit {
  id: OrgUnitId;
  name: string;
  parentId: OrgUnitId | null;
}

export function isDescendant(
  units: ReadonlyMap<OrgUnitId, OrgUnit>,
  candidate: OrgUnitId,
  ancestor: OrgUnitId,
): boolean {
  let current = units.get(candidate)?.parentId ?? null;
  while (current) {
    if (current === ancestor) return true;
    current = units.get(current)?.parentId ?? null;
  }
  return false;
}

/** Prevent cycles when moving an OU under another node. */
export function wouldCreateCycle(
  units: ReadonlyMap<OrgUnitId, OrgUnit>,
  moving: OrgUnitId,
  newParent: OrgUnitId,
): boolean {
  return moving === newParent || isDescendant(units, newParent, moving);
}
