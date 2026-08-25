/**
 * SYS-CRM-001 — contact + tag use cases.
 */

import { ValidationError, NotFoundError, ConflictError } from '@email-platform/domain-core';
import {
  applyContactPatch,
  type ContactAttributes,
  type CrmContact,
  type CrmTag,
} from '../domain/contact';
import { isDialablePhone, normalizePhone } from '../domain/phone';
import type { Clock, CrmRepo, IdGenerator } from '../ports/outbound/repositories';

export interface CrmDeps {
  repo: CrmRepo;
  clock: Clock;
  ids: IdGenerator;
}

export class CrmContactsService {
  constructor(private readonly deps: CrmDeps) {}

  /** Newest first, id as a deterministic tiebreak. */
  async listContacts(): Promise<CrmContact[]> {
    const contacts = await this.deps.repo.contacts.list();
    return contacts.sort(
      (a, b) => b.createdAt.localeCompare(a.createdAt) || a.id.localeCompare(b.id),
    );
  }

  async getContact(id: string): Promise<CrmContact> {
    const contact = await this.deps.repo.contacts.get(id);
    if (!contact) throw new NotFoundError(`Contact ${id} not found.`);
    return contact;
  }

  /** The dedupe lookup: exact match on the normalised number. */
  async findByPhone(phone: string): Promise<CrmContact | null> {
    const key = normalizePhone(phone);
    if (!key) return null;
    const contacts = await this.deps.repo.contacts.list();
    return contacts.find((c) => c.phoneNormalized === key) ?? null;
  }

  async createContact(attrs: ContactAttributes): Promise<CrmContact> {
    const phone = attrs.phone.trim();
    if (!isDialablePhone(phone)) {
      throw new ValidationError(
        'Enter a valid phone number in international format, e.g. +14155550100.',
      );
    }
    const existing = await this.findByPhone(phone);
    if (existing) throw new ConflictError('A contact with that phone number already exists.');
    return this.insert(attrs, phone);
  }

  /**
   * Create-or-return by phone. The inbound path calls this: a webhook must never fail because the
   * customer already exists, and two records for one subscriber would split the thread history.
   */
  async upsertByPhone(
    attrs: ContactAttributes,
  ): Promise<{ contact: CrmContact; created: boolean }> {
    const phone = attrs.phone.trim();
    const existing = await this.findByPhone(phone);
    if (existing) {
      // Only fill blanks — a name typed by an agent outranks the WhatsApp profile name.
      const patch: Partial<ContactAttributes> = {};
      if (!existing.name && attrs.name) patch.name = attrs.name;
      if (Object.keys(patch).length === 0) return { contact: existing, created: false };
      const updated = applyContactPatch(existing, patch, this.deps.clock.now().toISOString());
      await this.deps.repo.contacts.save(updated);
      return { contact: updated, created: false };
    }
    return { contact: await this.insert(attrs, phone), created: true };
  }

  async updateContact(id: string, patch: Partial<ContactAttributes>): Promise<CrmContact> {
    const contact = await this.getContact(id);
    if (patch.phone !== undefined) {
      const phone = patch.phone.trim();
      if (!isDialablePhone(phone)) throw new ValidationError('Enter a valid phone number.');
      const clash = await this.findByPhone(phone);
      if (clash && clash.id !== id) {
        throw new ConflictError('Another contact already uses that phone number.');
      }
    }
    const updated = applyContactPatch(contact, patch, this.deps.clock.now().toISOString());
    await this.deps.repo.contacts.save(updated);
    return updated;
  }

  /**
   * Deletes the contact and detaches its deals (ON DELETE SET NULL, in file-store terms) so a
   * closed-won deal's value survives the contact being removed.
   */
  async deleteContact(id: string): Promise<void> {
    await this.getContact(id);
    const deals = await this.deps.repo.deals.list();
    const at = this.deps.clock.now().toISOString();
    for (const deal of deals) {
      if (deal.contactId === id)
        await this.deps.repo.deals.save({ ...deal, contactId: null, updatedAt: at });
    }
    await this.deps.repo.contacts.delete(id);
  }

  async listTags(): Promise<CrmTag[]> {
    const tags = await this.deps.repo.tags.list();
    return tags.sort((a, b) => a.name.localeCompare(b.name));
  }

  async createTag(name: string, color: string): Promise<CrmTag> {
    const trimmed = name.trim();
    if (!trimmed) throw new ValidationError('Enter a tag name.');
    const tag: CrmTag = {
      id: this.deps.ids.next('tag'),
      name: trimmed,
      color,
      createdAt: this.deps.clock.now().toISOString(),
    };
    await this.deps.repo.tags.save(tag);
    return tag;
  }

  /** Removes the tag and drops it from every contact that carried it. */
  async deleteTag(id: string): Promise<void> {
    const at = this.deps.clock.now().toISOString();
    for (const contact of await this.deps.repo.contacts.list()) {
      if (!contact.tagIds.includes(id)) continue;
      await this.deps.repo.contacts.save({
        ...contact,
        tagIds: contact.tagIds.filter((t) => t !== id),
        updatedAt: at,
      });
    }
    await this.deps.repo.tags.delete(id);
  }

  private async insert(attrs: ContactAttributes, phone: string): Promise<CrmContact> {
    const at = this.deps.clock.now().toISOString();
    const contact: CrmContact = {
      id: this.deps.ids.next('cnt'),
      phone,
      phoneNormalized: normalizePhone(phone),
      name: attrs.name?.trim() || undefined,
      email: attrs.email?.trim() || undefined,
      company: attrs.company?.trim() || undefined,
      notes: attrs.notes?.trim() || undefined,
      tagIds: attrs.tagIds ? [...attrs.tagIds] : [],
      createdAt: at,
      updatedAt: at,
    };
    await this.deps.repo.contacts.save(contact);
    return contact;
  }
}
