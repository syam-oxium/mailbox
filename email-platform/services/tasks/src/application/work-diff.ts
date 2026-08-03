/**
 * SYS-TSK-002 — pure helpers that turn an item patch into human-readable activity entries.
 * Display values (state/label names, user ids) are resolved by the caller at write time.
 */

export interface FieldChange {
  field: string;
  from?: string | null;
  to?: string | null;
}

/** One entry when a scalar display value changed; null when unchanged. */
export function diffScalar(
  field: string,
  from: string | null | undefined,
  to: string | null | undefined,
): FieldChange | null {
  const a = from ?? null;
  const b = to ?? null;
  return a === b ? null : { field, from: a, to: b };
}

/**
 * Add/remove entries for a multi-value field (assignees, labels, modules): an addition is
 * {from: null, to: name}, a removal is {from: name, to: null}.
 */
export function diffList(
  field: string,
  before: readonly string[],
  after: readonly string[],
  nameOf: (id: string) => string,
): FieldChange[] {
  const prev = new Set(before);
  const next = new Set(after);
  const changes: FieldChange[] = [];
  for (const id of after) {
    if (!prev.has(id)) changes.push({ field, from: null, to: nameOf(id) });
  }
  for (const id of before) {
    if (!next.has(id)) changes.push({ field, from: nameOf(id), to: null });
  }
  return changes;
}
