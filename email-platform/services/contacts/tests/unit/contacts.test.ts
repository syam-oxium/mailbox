import { describe, it, expect } from 'vitest';
import {
  createContacts,
  exportVCard,
  parseVCard,
  isDuplicate,
  merge,
  autocomplete,
  type Contact,
} from '../../src/index';

function baseContact(over: Partial<Contact> = {}): Contact {
  return {
    id: over.id ?? 'c1',
    ownerId: 'me@acme.com',
    firstName: over.firstName ?? 'Ada',
    lastName: over.lastName ?? 'Lovelace',
    org: over.org,
    title: over.title,
    emails: over.emails ?? [{ type: 'work', address: 'ada@acme.com' }],
    phones: over.phones ?? [],
    notes: over.notes,
    groupIds: over.groupIds ?? [],
    source: over.source ?? 'personal',
    updatedAt: over.updatedAt ?? new Date('2026-01-01T00:00:00Z'),
  };
}

describe('contacts / CRUD + search (SYS-CON-001)', () => {
  it('creates and finds a contact across fields', async () => {
    const { service } = createContacts();
    await service.create({
      ownerId: 'me@acme.com',
      firstName: 'Grace',
      lastName: 'Hopper',
      org: 'Navy',
      emails: [{ type: 'work', address: 'grace@navy.mil' }],
    });
    expect(await service.search('me@acme.com', 'navy')).toHaveLength(1);
    expect(await service.search('me@acme.com', 'grace@navy')).toHaveLength(1);
    expect(await service.search('me@acme.com', 'nobody')).toHaveLength(0);
  });
});

describe('contacts / vCard round-trip (SYS-CON-005/006)', () => {
  it('exports and re-imports without losing fields', () => {
    const card = exportVCard({
      firstName: 'Ada',
      lastName: 'Lovelace',
      org: 'Analytical Engine, Inc',
      title: 'Mathematician',
      emails: [{ type: 'work', address: 'ada@acme.com' }],
      phones: [{ type: 'mobile', number: '+15551234' }],
      notes: 'First programmer',
    });
    expect(card).toContain('VERSION:3.0');
    const parsed = parseVCard(card);
    expect(parsed.firstName).toBe('Ada');
    expect(parsed.org).toBe('Analytical Engine, Inc');
    expect(parsed.emails[0]?.address).toBe('ada@acme.com');
    expect(parsed.phones[0]?.number).toBe('+15551234');
  });
});

describe('contacts / dedupe + merge (SYS-CON-007)', () => {
  it('detects duplicates by shared email and merges without field loss', () => {
    const a = baseContact({ id: 'a', phones: [{ type: 'work', number: '111' }] });
    const b = baseContact({
      id: 'b',
      org: 'ACME',
      emails: [
        { type: 'home', address: 'ada@home.com' },
        { type: 'work', address: 'ada@acme.com' },
      ],
      phones: [{ type: 'mobile', number: '222' }],
    });
    expect(isDuplicate(a, b)).toBe(true);
    const merged = merge(a, b);
    expect(merged.org).toBe('ACME');
    expect(merged.emails).toHaveLength(2);
    expect(merged.phones).toHaveLength(2);
  });
});

describe('contacts / GAL + autocomplete (SYS-CON-002/003)', () => {
  it('populates the GAL from the directory and respects field visibility', async () => {
    const { service, directory } = createContacts({
      policy: {
        galVisibility: { showEmail: true, showPhone: false, showTitle: false },
        autoCollectAllowed: true,
      },
    });
    directory.set([
      { email: 'cto@acme.com', firstName: 'Cto', lastName: 'Person', title: 'CTO', phone: '999' },
    ]);
    const gal = await service.refreshGal('me@acme.com');
    expect(gal[0]?.emails).toHaveLength(1);
    expect(gal[0]?.phones).toHaveLength(0); // phone hidden by policy
    expect(gal[0]?.title).toBeUndefined();
  });

  it('ranks recent recipients above GAL in autocomplete', () => {
    const suggestions = autocomplete({
      query: 'a',
      personal: [],
      gal: [baseContact({ id: 'g', source: 'gal' })],
      recent: ['ada@acme.com'],
    });
    expect(suggestions[0]?.source).toBe('recent');
  });
});

describe('contacts / groups (SYS-CON-004)', () => {
  it('uses a group as a send-to list', async () => {
    const { service } = createContacts();
    const a = await service.create({
      ownerId: 'me@acme.com',
      firstName: 'A',
      emails: [{ type: 'work', address: 'a@acme.com' }],
    });
    const b = await service.create({
      ownerId: 'me@acme.com',
      firstName: 'B',
      emails: [{ type: 'work', address: 'b@acme.com' }],
    });
    const group = await service.createGroup('me@acme.com', 'Team');
    await service.addToGroup(a.id, group.id);
    await service.addToGroup(b.id, group.id);
    const recipients = await service.groupRecipients('me@acme.com', group.id);
    expect(recipients.sort()).toEqual(['a@acme.com', 'b@acme.com']);
  });
});

describe('contacts / auto-collect (SYS-CON-008)', () => {
  it('collects unknown recipients only when policy allows', async () => {
    const off = createContacts({
      policy: {
        galVisibility: { showEmail: true, showPhone: true, showTitle: true },
        autoCollectAllowed: false,
      },
    });
    expect(await off.service.autoCollect('me@acme.com', 'new@x.com')).toBeNull();

    const on = createContacts();
    const created = await on.service.autoCollect('me@acme.com', 'new@x.com', 'New Person');
    expect(created?.emails[0]?.address).toBe('new@x.com');
    // Idempotent: second collect of same address is a no-op.
    expect(await on.service.autoCollect('me@acme.com', 'new@x.com')).toBeNull();
  });
});
