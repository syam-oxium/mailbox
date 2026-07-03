import type { Contact, ContactGroup } from '../../domain/contact';

export interface Clock {
  now(): Date;
}

export interface IdGenerator {
  next(prefix: string): string;
}

export interface ContactsRepo {
  put(contact: Contact): Promise<void>;
  get(id: string): Promise<Contact | null>;
  remove(id: string): Promise<void>;
  byOwner(ownerId: string): Promise<Contact[]>;

  putGroup(group: ContactGroup): Promise<void>;
  groupsByOwner(ownerId: string): Promise<ContactGroup[]>;
}

/** SYS-CON-002 — directory source for the Global Address List. */
export interface DirectoryEntry {
  email: string;
  firstName: string;
  lastName: string;
  org?: string;
  title?: string;
  phone?: string;
}

export interface DirectoryPort {
  list(): Promise<DirectoryEntry[]>;
}
