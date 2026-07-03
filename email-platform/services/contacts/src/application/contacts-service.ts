import { NotFoundError, PermissionDeniedError, ValidationError } from '@email-platform/domain-core';
import { matchesQuery, type Contact, type ContactGroup } from '../domain/contact';
import { exportVCard, parseVCard, exportCsv, type VCardContact } from '../domain/vcard';
import { isDuplicate, merge } from '../domain/dedupe';
import { autocomplete, type Suggestion } from '../domain/autocomplete';
import type {
  ContactsRepo,
  Clock,
  IdGenerator,
  DirectoryPort,
  DirectoryEntry,
} from '../ports/outbound/ports';

export interface GalFieldVisibility {
  showEmail: boolean;
  showPhone: boolean;
  showTitle: boolean;
}

export interface ContactsPolicy {
  /** SYS-CON-002 — policy-controlled GAL field visibility. */
  galVisibility: GalFieldVisibility;
  /** SYS-CON-008 — auto-collect recipients into personal contacts. */
  autoCollectAllowed: boolean;
}

export interface ContactsDeps {
  repo: ContactsRepo;
  directory: DirectoryPort;
  clock: Clock;
  ids: IdGenerator;
  policy: ContactsPolicy;
}

export interface CreateContactInput {
  ownerId: string;
  firstName?: string;
  lastName?: string;
  org?: string;
  title?: string;
  emails?: { type: 'work' | 'home' | 'other'; address: string }[];
  phones?: { type: 'work' | 'home' | 'mobile' | 'other'; number: string }[];
  notes?: string;
}

export class ContactsService {
  constructor(private readonly deps: ContactsDeps) {}

  // SYS-CON-001 — CRUD.
  async create(input: CreateContactInput): Promise<Contact> {
    if (!input.firstName && !input.lastName && !(input.emails ?? []).length) {
      throw new ValidationError('a contact needs a name or an email');
    }
    const contact: Contact = {
      id: this.deps.ids.next('con'),
      ownerId: input.ownerId,
      firstName: input.firstName ?? '',
      lastName: input.lastName ?? '',
      org: input.org,
      title: input.title,
      emails: input.emails ?? [],
      phones: input.phones ?? [],
      notes: input.notes,
      groupIds: [],
      source: 'personal',
      updatedAt: this.deps.clock.now(),
    };
    await this.deps.repo.put(contact);
    return contact;
  }

  async update(id: string, patch: Partial<CreateContactInput>): Promise<Contact> {
    const existing = await this.requirePersonal(id);
    const updated: Contact = {
      ...existing,
      firstName: patch.firstName ?? existing.firstName,
      lastName: patch.lastName ?? existing.lastName,
      org: patch.org ?? existing.org,
      title: patch.title ?? existing.title,
      emails: patch.emails ?? existing.emails,
      phones: patch.phones ?? existing.phones,
      notes: patch.notes ?? existing.notes,
      updatedAt: this.deps.clock.now(),
    };
    await this.deps.repo.put(updated);
    return updated;
  }

  async remove(id: string): Promise<void> {
    await this.requirePersonal(id);
    await this.deps.repo.remove(id);
  }

  // SYS-CON-001 — search across fields (personal contacts).
  async search(ownerId: string, query: string): Promise<Contact[]> {
    const all = await this.deps.repo.byOwner(ownerId);
    return all.filter((c) => matchesQuery(c, query));
  }

  // SYS-CON-004 — contact groups usable as send-to lists.
  async createGroup(ownerId: string, name: string): Promise<ContactGroup> {
    const group: ContactGroup = { id: this.deps.ids.next('grp'), ownerId, name };
    await this.deps.repo.putGroup(group);
    return group;
  }

  async addToGroup(contactId: string, groupId: string): Promise<Contact> {
    const contact = await this.requirePersonal(contactId);
    if (!contact.groupIds.includes(groupId)) contact.groupIds.push(groupId);
    await this.deps.repo.put(contact);
    return contact;
  }

  async groupRecipients(ownerId: string, groupId: string): Promise<string[]> {
    const all = await this.deps.repo.byOwner(ownerId);
    return all
      .filter((c) => c.groupIds.includes(groupId))
      .map((c) => c.emails[0]?.address)
      .filter((a): a is string => Boolean(a));
  }

  // SYS-CON-005 — import/export (vCard + CSV).
  async importVCard(ownerId: string, vcard: string): Promise<Contact> {
    const parsed = parseVCard(vcard);
    return this.create({ ownerId, ...parsed });
  }

  async exportVCard(id: string): Promise<string> {
    const contact = await this.requirePersonal(id);
    return exportVCard(contact);
  }

  async exportAllCsv(ownerId: string): Promise<string> {
    const all = await this.deps.repo.byOwner(ownerId);
    return exportCsv(all as VCardContact[]);
  }

  // SYS-CON-002 — GAL populated from the directory with field-visibility policy.
  async refreshGal(ownerId: string): Promise<Contact[]> {
    const entries = await this.deps.directory.list();
    const vis = this.deps.policy.galVisibility;
    const gal: Contact[] = entries.map((e: DirectoryEntry) => ({
      id: `gal:${e.email}`,
      ownerId,
      firstName: e.firstName,
      lastName: e.lastName,
      org: e.org,
      title: vis.showTitle ? e.title : undefined,
      emails: vis.showEmail ? [{ type: 'work', address: e.email }] : [],
      phones: vis.showPhone && e.phone ? [{ type: 'work', number: e.phone }] : [],
      groupIds: [],
      source: 'gal',
      updatedAt: this.deps.clock.now(),
    }));
    return gal;
  }

  // SYS-CON-003 — compose autocomplete (personal + GAL + recent).
  async autocomplete(ownerId: string, query: string, recent: string[]): Promise<Suggestion[]> {
    const personal = await this.deps.repo.byOwner(ownerId);
    const gal = await this.refreshGal(ownerId);
    return autocomplete({ query, personal, gal, recent });
  }

  /** SYS-CON-008 — auto-collect a recipient into personal contacts (policy-gated). */
  async autoCollect(ownerId: string, email: string, name?: string): Promise<Contact | null> {
    if (!this.deps.policy.autoCollectAllowed) return null;
    const existing = await this.deps.repo.byOwner(ownerId);
    if (
      existing.some((c) => c.emails.some((e) => e.address.toLowerCase() === email.toLowerCase()))
    ) {
      return null;
    }
    const [first = '', ...rest] = (name ?? email.split('@')[0] ?? '').split(' ');
    return this.create({
      ownerId,
      firstName: first,
      lastName: rest.join(' '),
      emails: [{ type: 'other', address: email }],
    });
  }

  // SYS-CON-007 — find duplicates and merge without field loss.
  async findDuplicates(ownerId: string): Promise<[Contact, Contact][]> {
    const all = await this.deps.repo.byOwner(ownerId);
    const pairs: [Contact, Contact][] = [];
    for (let i = 0; i < all.length; i += 1) {
      for (let j = i + 1; j < all.length; j += 1) {
        if (isDuplicate(all[i]!, all[j]!)) pairs.push([all[i]!, all[j]!]);
      }
    }
    return pairs;
  }

  async mergeContacts(keepId: string, mergeId: string): Promise<Contact> {
    const keep = await this.requirePersonal(keepId);
    const drop = await this.requirePersonal(mergeId);
    const merged = merge(keep, drop);
    await this.deps.repo.put(merged);
    await this.deps.repo.remove(mergeId);
    return merged;
  }

  private async requirePersonal(id: string): Promise<Contact> {
    const contact = await this.deps.repo.get(id);
    if (!contact) throw new NotFoundError(`contact ${id} not found`);
    if (contact.source === 'gal') {
      throw new PermissionDeniedError('GAL contacts are read-only');
    }
    return contact;
  }
}
