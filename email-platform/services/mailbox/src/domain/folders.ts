/** Folders & labels (Doc-1 SYS-MBX-001). System folders are fixed; labels are user-defined,
 * nestable, and colored. */

export const SYSTEM_FOLDERS = [
  'Inbox',
  'Starred',
  'Snoozed',
  'Sent',
  'Drafts',
  'Spam',
  'Trash',
  'Archive',
] as const;

export type SystemFolder = (typeof SYSTEM_FOLDERS)[number];

export interface Label {
  id: string;
  name: string;
  color: string;
  /** Parent label id for nesting, or null for top-level. */
  parentId: string | null;
}

export function isSystemFolder(name: string): name is SystemFolder {
  return (SYSTEM_FOLDERS as readonly string[]).includes(name);
}

/** Reject cycles and missing parents when nesting labels. */
export function validateLabelTree(labels: Label[]): boolean {
  const byId = new Map(labels.map((l) => [l.id, l]));
  for (const label of labels) {
    let cur: Label | undefined = label;
    const seen = new Set<string>();
    while (cur && cur.parentId) {
      if (seen.has(cur.id)) return false;
      seen.add(cur.id);
      const parent = byId.get(cur.parentId);
      if (!parent) return false;
      cur = parent;
    }
  }
  return true;
}
