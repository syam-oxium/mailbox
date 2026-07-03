/**
 * SYS-CON-007 — De-duplication / merge without field loss.
 */
import type { Contact, ContactEmail, ContactPhone } from './contact';

/** Two contacts are duplicate candidates if they share any email, or same full name. */
export function isDuplicate(a: Contact, b: Contact): boolean {
  const emailsA = new Set(a.emails.map((e) => e.address.toLowerCase()));
  if (a.emails.length && b.emails.some((e) => emailsA.has(e.address.toLowerCase()))) return true;
  const nameA = `${a.firstName} ${a.lastName}`.trim().toLowerCase();
  const nameB = `${b.firstName} ${b.lastName}`.trim().toLowerCase();
  return nameA !== '' && nameA === nameB;
}

function uniqueEmails(emails: ContactEmail[]): ContactEmail[] {
  const seen = new Set<string>();
  const out: ContactEmail[] = [];
  for (const e of emails) {
    const key = e.address.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(e);
  }
  return out;
}

function uniquePhones(phones: ContactPhone[]): ContactPhone[] {
  const seen = new Set<string>();
  const out: ContactPhone[] = [];
  for (const p of phones) {
    const key = p.number.replace(/[^\d+]/g, '');
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(p);
  }
  return out;
}

/**
 * Merge `b` into `a` keeping the most complete value for each scalar field and
 * the union of multi-valued fields (no field loss).
 */
export function merge(a: Contact, b: Contact): Contact {
  return {
    ...a,
    firstName: a.firstName || b.firstName,
    lastName: a.lastName || b.lastName,
    org: a.org ?? b.org,
    title: a.title ?? b.title,
    notes: [a.notes, b.notes].filter(Boolean).join('\n') || undefined,
    emails: uniqueEmails([...a.emails, ...b.emails]),
    phones: uniquePhones([...a.phones, ...b.phones]),
    groupIds: [...new Set([...a.groupIds, ...b.groupIds])],
    updatedAt: a.updatedAt.getTime() >= b.updatedAt.getTime() ? a.updatedAt : b.updatedAt,
  };
}
