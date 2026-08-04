/** Compose suite (Doc-1 SYS-MBX-002): drafts, scheduled send, undo send, templates, confidential. */

import type { AttachmentMeta } from './message';

export interface Draft {
  id: string;
  to: string[];
  cc: string[];
  bcc: string[];
  subject: string;
  body: string;
  updatedAt: string;
  attachments?: AttachmentMeta[];
}

export interface ConfidentialOptions {
  expiresAt?: string;
  noForward: boolean;
  requirePasscode: boolean;
}

export type OutboxState = 'undo_hold' | 'scheduled' | 'released' | 'canceled';

export interface OutboxEntry {
  id: string;
  draftId: string;
  to: string[];
  /** Cc recipients — carried so a held/scheduled release delivers them (optional: legacy entries lack it). */
  cc?: string[];
  /** Bcc recipients — envelope-only at transport, never a visible header. */
  bcc?: string[];
  subject: string;
  body: string;
  state: OutboxState;
  /** When the message should actually be handed to transport. */
  dueAt: string;
  confidential?: ConfidentialOptions;
  attachments?: AttachmentMeta[];
}

export const DEFAULT_UNDO_WINDOW_SECONDS = 15;

/** Create an outbox entry honoring scheduled-send or the undo-send hold window. */
export function queueForSend(params: {
  id: string;
  draft: Draft;
  now: Date;
  scheduledAt?: Date;
  undoWindowSeconds?: number;
  confidential?: ConfidentialOptions;
}): OutboxEntry {
  const undo = params.undoWindowSeconds ?? DEFAULT_UNDO_WINDOW_SECONDS;
  const due = params.scheduledAt ?? new Date(params.now.getTime() + undo * 1000);
  return {
    id: params.id,
    draftId: params.draft.id,
    to: params.draft.to,
    ...(params.draft.cc.length ? { cc: params.draft.cc } : {}),
    ...(params.draft.bcc.length ? { bcc: params.draft.bcc } : {}),
    subject: params.draft.subject,
    body: params.draft.body,
    state: params.scheduledAt ? 'scheduled' : 'undo_hold',
    dueAt: due.toISOString(),
    ...(params.confidential ? { confidential: params.confidential } : {}),
    ...(params.draft.attachments?.length ? { attachments: params.draft.attachments } : {}),
  };
}

export function canUndo(entry: OutboxEntry, now: Date): boolean {
  return (
    (entry.state === 'undo_hold' || entry.state === 'scheduled') &&
    Date.parse(entry.dueAt) > now.getTime()
  );
}

export function dueForRelease(entries: OutboxEntry[], now: Date): OutboxEntry[] {
  return entries.filter(
    (e) =>
      (e.state === 'undo_hold' || e.state === 'scheduled') && Date.parse(e.dueAt) <= now.getTime(),
  );
}

/** Render a template, substituting {{placeholders}} from a values map. */
export function renderTemplate(template: string, values: Record<string, string>): string {
  return template.replace(/\{\{\s*(\w+)\s*\}\}/g, (_m, key: string) => values[key] ?? '');
}
