/**
 * SYS-DAU-005 — Authored document: an editable instance (from a template or blank) that carries the
 * block content, the concrete recipient bindings, and the variable values. When sent, it is
 * rendered to a PDF that flows into the e-sign pipeline. Pure entity.
 */

import type { BlockDocument } from './blocks';
import type { VariableDef, VariableValues } from './variables';
import type { RecipientBinding, RecipientRole } from './recipients';
import type { DocumentStampInfo } from './stamp-info';
import type { DocumentTheme } from './theme';

export type AuthoredDocumentStatus = 'draft' | 'sent';

/**
 * SYS-DAU-009 — Append-only draft snapshot: the document as it looked at `at`. Restore never
 * rewrites history — it snapshots the current state and replaces the head, PandaDoc-style.
 */
export interface DocumentRevision {
  at: string;
  title: string;
  content: BlockDocument;
  variables: VariableDef[];
  variableValues: VariableValues;
  roles: RecipientRole[];
  bindings: RecipientBinding[];
  theme: DocumentTheme | null;
  /** Set when this snapshot was taken by a restore action (points at the restored revision). */
  restoredFrom?: string;
}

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
  /** e-Stamp snapshot for stamped agreements (SYS-DAU-006); null for plain documents. */
  stamp: DocumentStampInfo | null;
  /** Resolved style bundle (SYS-DAU-007); null renders with the default theme. */
  theme: DocumentTheme | null;
  /** Draft history, oldest → newest (SYS-DAU-009); absent on legacy records. */
  revisions?: DocumentRevision[];
  /** ISO `at` of the revision the head was last restored from; cleared by the next edit. */
  restoredFrom?: string;
  status: AuthoredDocumentStatus;
  /** Set once sent: the services/documents document id the rendered PDF became. */
  signingDocumentId: string | null;
  createdAt: string;
  updatedAt: string;
}

export function bindingFor(doc: AuthoredDocument, roleId: string): RecipientBinding | undefined {
  return doc.bindings.find((b) => b.roleId === roleId);
}
