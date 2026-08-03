/**
 * SYS-TSK-002 — Work management (Plane-style projects). A Project is the container for work
 * items, states, labels, cycles and modules. Items get per-project sequential numbers rendered
 * as `IDENTIFIER-seq` (e.g. WEB-42); `nextSeq` is the counter for the next item.
 */

export interface Project {
  id: string;
  name: string;
  /** Short uppercase code used in item keys (e.g. "WEB"). Unique across live projects. */
  identifier: string;
  description?: string;
  /** Hex accent color for avatars/badges. */
  color: string;
  /** Single-character or emoji glyph shown in the project avatar. */
  icon?: string;
  leadId?: string | null;
  memberIds: string[];
  nextSeq: number;
  createdBy: string;
  createdAt: string;
  archivedAt?: string | null;
}

const IDENTIFIER_RE = /^[A-Z][A-Z0-9]{0,5}$/;

/** True when the identifier is 1–6 chars, uppercase alphanumeric, starting with a letter. */
export function isValidIdentifier(identifier: string): boolean {
  return IDENTIFIER_RE.test(identifier);
}

/** Derive a default identifier from a project name ("Website Revamp" → "WEB"). */
export function deriveIdentifier(name: string): string {
  const letters = name.toUpperCase().replace(/[^A-Z0-9]/g, '');
  const candidate = letters.slice(0, 3) || 'PRJ';
  return /^[A-Z]/.test(candidate) ? candidate : `P${candidate}`.slice(0, 6);
}

/** Item key shown across the UI, e.g. "WEB-42". */
export function itemKey(project: Pick<Project, 'identifier'>, seq: number): string {
  return `${project.identifier}-${seq}`;
}
