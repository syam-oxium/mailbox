import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, resolve } from 'node:path';

const here = dirname(fileURLToPath(import.meta.url));
export const REPO_ROOT = resolve(here, '../../..');
export const PROJECT_ROOT = resolve(REPO_ROOT, '..');

export const SYS_DOC = resolve(PROJECT_ROOT, '01-System-Backend-Requirements.md');
export const UI_DOC = resolve(PROJECT_ROOT, '02-Frontend-UIUX-Accessibility-Requirements.md');
export const MATRIX_PATH = resolve(REPO_ROOT, 'docs/traceability/matrix.yaml');

export type Status = 'planned' | 'in_progress' | 'done' | 'accepted_gap';

export interface RequirementEntry {
  module: string;
  status: Status;
  /** Test/evidence file globs (relative to repo root) proving the requirement is met. */
  evidence: string[];
  note?: string;
}

/** Maps a SYS area code to its owning module (Doc-1 §11.3). */
const SYS_MODULE: Record<string, string> = {
  FND: 'services/identity-directory',
  ADM: 'services/identity-directory',
  TRN: 'services/transport-routing',
  AUTH: 'services/auth-email',
  REP: 'services/reputation',
  DEL: 'services/deliverability',
  INB: 'services/inbound-security',
  MBX: 'services/mailbox',
  SMB: 'services/shared-mailbox',
  CAL: 'services/calendar',
  CON: 'services/contacts',
  SEC: 'services/security-access',
  CMP: 'services/compliance-archival',
  INT: 'services/migration',
  WAM: 'services/admin-control-plane',
  MTA: 'services/mta',
  NFR: 'cross-cutting',
  ARCH: 'monorepo',
  ENG: 'monorepo',
};

/** Admin-surface UI areas live in the admin console; the rest in webmail. */
const UI_ADMIN_AREAS = new Set(['ADM', 'DELIV', 'QUAR']);

export function moduleForId(id: string): string {
  if (id.startsWith('SYS-')) {
    const area = id.split('-')[1] ?? '';
    return SYS_MODULE[area] ?? 'unmapped';
  }
  // UI-*
  const area = id.split('-')[1] ?? '';
  if (UI_ADMIN_AREAS.has(area)) return 'apps/admin-console';
  return 'apps/webmail';
}

export function extractIds(): string[] {
  const sys = readFileSync(SYS_DOC, 'utf8');
  const ui = readFileSync(UI_DOC, 'utf8');
  const sysIds = sys.match(/SYS-[A-Z]+-\d+/g) ?? [];
  const uiIds = ui.match(/UI-[A-Z0-9]+-\d+/g) ?? [];
  return [...new Set([...sysIds, ...uiIds])].sort();
}
