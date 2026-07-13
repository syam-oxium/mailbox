/**
 * SYS-DAU-005 — Authored document: an editable instance (from a template or blank) that carries the
 * block content, the concrete recipient bindings, and the variable values. When sent, it is
 * rendered to a PDF that flows into the e-sign pipeline. Pure entity.
 */

import type { BlockDocument } from './blocks';
import type { VariableDef, VariableValues } from './variables';
import type { RecipientBinding, RecipientRole } from './recipients';

export type AuthoredDocumentStatus = 'draft' | 'sent';

export interface AuthoredDocument {
  id: string;
  title: string;
  ownerId: string;
  /** Template it was created from, if any (kept for provenance only — content is a copy). */
  templateId: string | null;
  content: BlockDocument;
  variables: VariableDef[];
  variableValues: VariableValues;
  roles: RecipientRole[];
  bindings: RecipientBinding[];
  status: AuthoredDocumentStatus;
  /** Set once sent: the services/documents document id the rendered PDF became. */
  signingDocumentId: string | null;
  createdAt: string;
  updatedAt: string;
}

export function bindingFor(doc: AuthoredDocument, roleId: string): RecipientBinding | undefined {
  return doc.bindings.find((b) => b.roleId === roleId);
}
