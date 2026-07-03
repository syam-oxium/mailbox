import { describe, it, expect } from 'vitest';
import { createContacts } from '@email-platform/contacts';

/** SYS-CON-005/006 — vCard import/export round-trip and SYS-CON-007 dedupe/merge. */
describe('Contacts vCard & dedupe (SYS-CON-005/006/007)', () => {
  it('round-trips a contact through vCard export → import', async () => {
    const { service } = createContacts();
    const created = await service.create({
      ownerId: 'me',
      firstName: 'Ada',
      lastName: 'Lovelace',
      org: 'Analytical Engines',
      emails: [{ type: 'work', address: 'ada@acme.example' }],
    });
    const vcard = await service.exportVCard(created.id);
    expect(vcard).toContain('BEGIN:VCARD');
    expect(vcard).toContain('ada@acme.example');

    const imported = await service.importVCard('other', vcard);
    expect(imported.firstName).toBe('Ada');
    expect(imported.emails[0]?.address).toBe('ada@acme.example');
  });

  it('merges duplicate contacts without losing fields (SYS-CON-007)', async () => {
    const { service } = createContacts();
    const a = await service.create({
      ownerId: 'me',
      firstName: 'Grace',
      emails: [{ type: 'work', address: 'grace@acme.example' }],
    });
    const b = await service.create({
      ownerId: 'me',
      firstName: 'Grace',
      lastName: 'Hopper',
      phones: [{ type: 'mobile', number: '+1-555-0100' }],
    });
    const merged = await service.mergeContacts(a.id, b.id);
    expect(merged.lastName).toBe('Hopper');
    expect(merged.emails.map((e) => e.address)).toContain('grace@acme.example');
    expect(merged.phones.map((p) => p.number)).toContain('+1-555-0100');
  });

  it('exports all contacts as CSV (SYS-CON-006)', async () => {
    const { service } = createContacts();
    await service.create({ ownerId: 'me', firstName: 'Ada', emails: [] });
    const csv = await service.exportAllCsv('me');
    expect(csv.split('\n')[0]).toMatch(/name/i);
    expect(csv).toContain('Ada');
  });
});
