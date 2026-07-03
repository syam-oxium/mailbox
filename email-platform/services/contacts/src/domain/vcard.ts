/**
 * SYS-CON-005 / SYS-CON-006 — vCard 3.0 import/export (used for file exchange
 * and as the CardDAV resource body).
 */
import { ValidationError } from '@email-platform/domain-core';
import type { Contact, ContactEmail, ContactPhone } from './contact';

export type VCardContact = Omit<Contact, 'id' | 'ownerId' | 'groupIds' | 'source' | 'updatedAt'>;

function escape(value: string): string {
  return value
    .replace(/\\/g, '\\\\')
    .replace(/;/g, '\\;')
    .replace(/,/g, '\\,')
    .replace(/\n/g, '\\n');
}

function unescape(value: string): string {
  return value
    .replace(/\\n/g, '\n')
    .replace(/\\,/g, ',')
    .replace(/\\;/g, ';')
    .replace(/\\\\/g, '\\');
}

export function exportVCard(c: VCardContact): string {
  const lines: string[] = ['BEGIN:VCARD', 'VERSION:3.0'];
  lines.push(`N:${escape(c.lastName)};${escape(c.firstName)};;;`);
  lines.push(`FN:${escape(`${c.firstName} ${c.lastName}`.trim())}`);
  if (c.org) lines.push(`ORG:${escape(c.org)}`);
  if (c.title) lines.push(`TITLE:${escape(c.title)}`);
  for (const e of c.emails) lines.push(`EMAIL;TYPE=${e.type.toUpperCase()}:${e.address}`);
  for (const p of c.phones) lines.push(`TEL;TYPE=${p.type.toUpperCase()}:${p.number}`);
  if (c.notes) lines.push(`NOTE:${escape(c.notes)}`);
  lines.push('END:VCARD');
  return lines.join('\r\n');
}

export function parseVCard(text: string): VCardContact {
  const lines = text.replace(/\r\n[ \t]/g, '').split(/\r?\n/);
  const contact: VCardContact = {
    firstName: '',
    lastName: '',
    emails: [],
    phones: [],
  };

  for (const raw of lines) {
    const idx = raw.indexOf(':');
    if (idx === -1) continue;
    const left = raw.slice(0, idx);
    const value = raw.slice(idx + 1);
    const [name = '', ...paramParts] = left.split(';');
    const typeParam = paramParts
      .map((p) => p.split('='))
      .find(([k]) => k?.toUpperCase() === 'TYPE')?.[1]
      ?.toLowerCase();

    switch (name.toUpperCase()) {
      case 'N': {
        const [last, first] = value.split(';');
        contact.lastName = unescape(last ?? '');
        contact.firstName = unescape(first ?? '');
        break;
      }
      case 'FN':
        if (!contact.firstName && !contact.lastName) {
          const parts = unescape(value).split(' ');
          contact.firstName = parts[0] ?? '';
          contact.lastName = parts.slice(1).join(' ');
        }
        break;
      case 'ORG':
        contact.org = unescape(value);
        break;
      case 'TITLE':
        contact.title = unescape(value);
        break;
      case 'EMAIL':
        contact.emails.push({
          type: (typeParam as ContactEmail['type']) ?? 'other',
          address: value,
        });
        break;
      case 'TEL':
        contact.phones.push({
          type: (typeParam as ContactPhone['type']) ?? 'other',
          number: value,
        });
        break;
      case 'NOTE':
        contact.notes = unescape(value);
        break;
      default:
        break;
    }
  }

  if (!contact.firstName && !contact.lastName && contact.emails.length === 0) {
    throw new ValidationError('vCard has no usable name or email');
  }
  return contact;
}

/** SYS-CON-005 — CSV export of a flat contact list. */
export function exportCsv(contacts: VCardContact[]): string {
  const header = 'First Name,Last Name,Org,Title,Email,Phone';
  const rows = contacts.map((c) =>
    [
      c.firstName,
      c.lastName,
      c.org ?? '',
      c.title ?? '',
      c.emails[0]?.address ?? '',
      c.phones[0]?.number ?? '',
    ]
      .map((f) => (f.includes(',') ? `"${f.replace(/"/g, '""')}"` : f))
      .join(','),
  );
  return [header, ...rows].join('\n');
}
