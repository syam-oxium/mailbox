/**
 * SYS-DAU-004 — Template: a reusable, named block document with declared variables and recipient
 * roles. A document is created FROM a template (or blank). Pure entity + validators.
 */

import { ValidationError } from '@email-platform/domain-core/errors';
import type { BlockDocument } from './blocks';
import type { VariableDef } from './variables';
import type { RecipientRole } from './recipients';
import type { DocumentTheme } from './theme';

export interface Template {
  id: string;
  title: string;
  /** Owner's normalized email. */
  ownerId: string;
  /** Grouping used by the gallery ("Agreements", "Proposals", …). */
  category: string;
  content: BlockDocument;
  variables: VariableDef[];
  roles: RecipientRole[];
  /** Style bundle documents created from this template start with (SYS-DAU-007). */
  theme: DocumentTheme | null;
  createdAt: string;
  updatedAt: string;
}

export function assertTitle(title: string): string {
  const clean = title.trim();
  if (!clean) throw new ValidationError('a title is required');
  if (clean.length > 200) throw new ValidationError('the title is too long');
  return clean;
}

/** Reject duplicate variable names up front — resolution is name-keyed. */
export function assertUniqueVariables(variables: VariableDef[]): void {
  const names = variables.map((v) => v.name.trim()).filter(Boolean);
  if (new Set(names).size !== names.length) {
    throw new ValidationError('variable names must be unique');
  }
}
