/**
 * SYS-CMP-003 — Complete-capture journaling.
 *
 * Every message (inbound and outbound) is captured immutably at the time it is
 * processed, independent of user actions (a later delete cannot erase the
 * journaled copy).
 */
import type { DataClass } from './retention';

export type Direction = 'inbound' | 'outbound' | 'internal';

export interface JournalRecord {
  id: string;
  messageId: string;
  direction: Direction;
  from: string;
  to: string[];
  subject: string;
  body: string;
  dataClasses: DataClass[];
  journaledAt: Date;
}

export interface JournalInput {
  messageId: string;
  direction: Direction;
  from: string;
  to: string[];
  subject: string;
  body: string;
  dataClasses?: DataClass[];
}

/** Naive content classifier used to tag records with data classes. */
export function classify(input: Pick<JournalInput, 'subject' | 'body'>): DataClass[] {
  const hay = `${input.subject} ${input.body}`.toLowerCase();
  const classes = new Set<DataClass>(['default']);
  if (/(invoice|payment|salary|account number|iban)/.test(hay)) classes.add('financial');
  if (/(ssn|passport|date of birth|home address)/.test(hay)) classes.add('pii');
  if (/(lawsuit|subpoena|nda|confidential legal)/.test(hay)) classes.add('legal');
  if (/(offer letter|termination|performance review)/.test(hay)) classes.add('hr');
  return [...classes];
}
