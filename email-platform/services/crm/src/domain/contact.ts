/**
 * SYS-CRM-001 — a CRM contact: one WhatsApp subscriber the workspace talks to.
 *
 * `phoneNormalized` is the dedupe key (digits only) and is derived, never entered: two records for
 * the same subscriber would split their conversation history in half.
 */

import { normalizePhone } from './phone';

export interface CrmTag {
  id: string;
  name: string;
  color: string;
  createdAt: string;
}

export interface CrmContact {
  id: string;
  /** As entered, for display. */
  phone: string;
  /** Derived dedupe key — digits only. Always `normalizePhone(phone)`. */
  phoneNormalized: string;
  name?: string;
  email?: string;
  company?: string;
  notes?: string;
  /** Tag ids; the tag records themselves live in their own store. */
  tagIds: string[];
  createdAt: string;
  updatedAt: string;
}

/** Fields a caller may set; `phoneNormalized`, ids and timestamps are owned by the service. */
export interface ContactAttributes {
  phone: string;
  name?: string;
  email?: string;
  company?: string;
  notes?: string;
  tagIds?: string[];
}

/** Immutable — returns a copy with the patch applied and `phoneNormalized` kept in step. */
export function applyContactPatch(
  contact: CrmContact,
  patch: Partial<ContactAttributes>,
  at: string,
): CrmContact {
  const next: CrmContact = { ...contact, updatedAt: at };
  if (patch.phone !== undefined) {
    next.phone = patch.phone;
    next.phoneNormalized = normalizePhone(patch.phone);
  }
  if (patch.name !== undefined) next.name = patch.name;
  if (patch.email !== undefined) next.email = patch.email;
  if (patch.company !== undefined) next.company = patch.company;
  if (patch.notes !== undefined) next.notes = patch.notes;
  if (patch.tagIds !== undefined) next.tagIds = [...patch.tagIds];
  return next;
}

/** What the inbox shows when a contact has no name yet: the number itself. */
export function contactDisplayName(contact: CrmContact): string {
  return contact.name?.trim() || `+${contact.phoneNormalized}`;
}
