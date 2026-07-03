import type {
  ContactsRepo,
  Clock,
  IdGenerator,
  DirectoryPort,
  DirectoryEntry,
} from '../../ports/outbound/ports';
import type { Contact, ContactGroup } from '../../domain/contact';

export class SystemClock implements Clock {
  now(): Date {
    return new Date();
  }
}

export class SequentialIds implements IdGenerator {
  private counters = new Map<string, number>();
  next(prefix: string): string {
    const n = (this.counters.get(prefix) ?? 0) + 1;
    this.counters.set(prefix, n);
    return `${prefix}-${n}`;
  }
}

export class InMemoryContactsRepo implements ContactsRepo {
  private contacts = new Map<string, Contact>();
  private groups = new Map<string, ContactGroup>();

  async put(contact: Contact): Promise<void> {
    this.contacts.set(contact.id, contact);
  }
  async get(id: string): Promise<Contact | null> {
    return this.contacts.get(id) ?? null;
  }
  async remove(id: string): Promise<void> {
    this.contacts.delete(id);
  }
  async byOwner(ownerId: string): Promise<Contact[]> {
    return [...this.contacts.values()].filter((c) => c.ownerId === ownerId);
  }
  async putGroup(group: ContactGroup): Promise<void> {
    this.groups.set(group.id, group);
  }
  async groupsByOwner(ownerId: string): Promise<ContactGroup[]> {
    return [...this.groups.values()].filter((g) => g.ownerId === ownerId);
  }
}

export class InMemoryDirectory implements DirectoryPort {
  constructor(private entries: DirectoryEntry[] = []) {}
  async list(): Promise<DirectoryEntry[]> {
    return this.entries;
  }
  set(entries: DirectoryEntry[]): void {
    this.entries = entries;
  }
}
