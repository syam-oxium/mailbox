/**
 * SYS-CON-001 — Personal contact entity with rich fields and search.
 */

export interface ContactEmail {
  type: 'work' | 'home' | 'other';
  address: string;
}

export interface ContactPhone {
  type: 'work' | 'home' | 'mobile' | 'other';
  number: string;
}

export interface Contact {
  id: string;
  ownerId: string;
  firstName: string;
  lastName: string;
  org?: string;
  title?: string;
  emails: ContactEmail[];
  phones: ContactPhone[];
  notes?: string;
  groupIds: string[];
  /** Source — directory (GAL) entries are read-only for the user. */
  source: 'personal' | 'gal';
  updatedAt: Date;
}

export interface ContactGroup {
  id: string;
  ownerId: string;
  name: string;
}

export function displayName(c: Pick<Contact, 'firstName' | 'lastName' | 'org'>): string {
  const name = `${c.firstName} ${c.lastName}`.trim();
  return name || c.org || '(no name)';
}

export function primaryEmail(c: Contact): string | undefined {
  return c.emails[0]?.address;
}

/** Field-spanning search (name, org, title, email, phone, notes). */
export function matchesQuery(c: Contact, query: string): boolean {
  const q = query.trim().toLowerCase();
  if (!q) return true;
  const hay = [
    c.firstName,
    c.lastName,
    c.org,
    c.title,
    c.notes,
    ...c.emails.map((e) => e.address),
    ...c.phones.map((p) => p.number),
  ]
    .filter(Boolean)
    .join(' ')
    .toLowerCase();
  return hay.includes(q);
}
