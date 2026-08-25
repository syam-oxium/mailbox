import { beforeEach, describe, expect, it } from 'vitest';
import { createCrm } from '../../src';
import type { CrmService } from '../../src/application/crm-service';

describe('CrmContactsService', () => {
  const NOW = new Date('2026-08-25T10:00:00.000Z');
  let crm: CrmService;

  beforeEach(() => {
    crm = createCrm({ clock: { now: () => NOW } }).service;
  });

  it('rejects a phone number Meta could not address', async () => {
    await expect(crm.contacts.createContact({ phone: '12345' })).rejects.toThrow(
      /valid phone number/,
    );
  });

  it('refuses a second contact on the same number', async () => {
    await crm.contacts.createContact({ phone: '+1 415 555 0100', name: 'Ada' });
    await expect(crm.contacts.createContact({ phone: '14155550100' })).rejects.toThrow(
      /already exists/,
    );
  });

  it('upserts by phone without clobbering an agent-entered name', async () => {
    const created = await crm.contacts.createContact({
      phone: '+14155550100',
      name: 'Ada Lovelace',
    });
    const { contact, created: wasCreated } = await crm.contacts.upsertByPhone({
      phone: '+14155550100',
      name: 'ada',
    });
    expect(wasCreated).toBe(false);
    expect(contact.id).toBe(created.id);
    expect(contact.name).toBe('Ada Lovelace');
  });

  it('fills a blank name from the WhatsApp profile', async () => {
    const created = await crm.contacts.createContact({ phone: '+14155550100' });
    const { contact } = await crm.contacts.upsertByPhone({ phone: '+14155550100', name: 'Ada' });
    expect(contact.id).toBe(created.id);
    expect(contact.name).toBe('Ada');
  });

  it('keeps the normalised key in step when the phone is edited', async () => {
    const contact = await crm.contacts.createContact({ phone: '+14155550100' });
    const updated = await crm.contacts.updateContact(contact.id, { phone: '+370 639 49836' });
    expect(updated.phoneNormalized).toBe('37063949836');
  });

  it('blocks an edit that would collide with another contact', async () => {
    await crm.contacts.createContact({ phone: '+14155550100' });
    const second = await crm.contacts.createContact({ phone: '+14155550101' });
    await expect(crm.contacts.updateContact(second.id, { phone: '+14155550100' })).rejects.toThrow(
      /already uses that phone/,
    );
  });

  it('detaches deals rather than deleting them with the contact', async () => {
    const contact = await crm.contacts.createContact({ phone: '+14155550100' });
    const pipeline = await crm.pipelines.createPipeline('Sales');
    const deal = await crm.pipelines.createDeal({
      pipelineId: pipeline.id,
      contactId: contact.id,
      title: 'Renewal',
      valueMinor: 1000,
    });

    await crm.contacts.deleteContact(contact.id);
    expect(await crm.pipelines.getDeal(deal.id)).toMatchObject({
      contactId: null,
      valueMinor: 1000,
    });
  });

  it('drops a deleted tag from every contact that carried it', async () => {
    const tag = await crm.contacts.createTag('VIP', '#f00');
    const contact = await crm.contacts.createContact({ phone: '+14155550100', tagIds: [tag.id] });

    await crm.contacts.deleteTag(tag.id);
    expect((await crm.contacts.getContact(contact.id)).tagIds).toEqual([]);
    expect(await crm.contacts.listTags()).toEqual([]);
  });
});
