/**
 * SYS-DOC-001 — Document control: a document is an owned, shareable container of immutable
 * versions with an optional check-out lock and an optional approval flow. All helpers are pure;
 * mutations return new objects (docs/adr/doc-signing-control-plan.md).
 */

import type { ApprovalFlow } from './approval';

export type ShareRole = 'viewer' | 'editor';

export interface ShareEntry {
  /** Normalized email of the person the document is shared with. */
  email: string;
  role: ShareRole;
  addedBy: string;
  addedAt: string;
}

/** Check-out lock: while held, only the holder may add versions. */
export interface DocumentLock {
  heldBy: string;
  acquiredAt: string;
}

/** One immutable stored revision. `version` is 1-based and strictly increasing. */
export interface DocumentVersion {
  version: number;
  blobId: string;
  filename: string;
  contentType: string;
  size: number;
  sha256: string;
  uploadedBy: string;
  uploadedAt: string;
  note?: string;
}

export interface DocumentRecord {
  id: string;
  title: string;
  /** Owner's normalized email. */
  ownerId: string;
  createdAt: string;
  updatedAt: string;
  /** Ascending by `version`; never empty after creation. */
  versions: DocumentVersion[];
  shares: ShareEntry[];
  lock: DocumentLock | null;
  approval: ApprovalFlow | null;
}

/** Who is acting. `canManageAll` = org-level documents.manage (admin override). */
export interface DocumentActor {
  email: string;
  canManageAll?: boolean;
}

export function normalizeEmail(email: string): string {
  return email.trim().toLowerCase();
}

export function shareFor(doc: DocumentRecord, email: string): ShareEntry | null {
  const normalized = normalizeEmail(email);
  return doc.shares.find((s) => s.email === normalized) ?? null;
}

export function canView(doc: DocumentRecord, actor: DocumentActor): boolean {
  const email = normalizeEmail(actor.email);
  if (actor.canManageAll === true || doc.ownerId === email || shareFor(doc, email) !== null) {
    return true;
  }
  // Being a listed approver grants view: approvers are emailed "open the document to decide" and
  // need not be separately shared. Access lasts as long as the flow does (a new version resets it).
  return doc.approval?.steps.some((s) => s.approver === email) ?? false;
}

export function canEdit(doc: DocumentRecord, actor: DocumentActor): boolean {
  const email = normalizeEmail(actor.email);
  if (actor.canManageAll === true || doc.ownerId === email) return true;
  return shareFor(doc, email)?.role === 'editor';
}

/** Owner-level control: sharing, deleting, force-unlock, approval + signature requests. */
export function canManage(doc: DocumentRecord, actor: DocumentActor): boolean {
  return actor.canManageAll === true || doc.ownerId === normalizeEmail(actor.email);
}

export function currentVersion(doc: DocumentRecord): DocumentVersion {
  const last = doc.versions[doc.versions.length - 1];
  if (!last) throw new Error(`document ${doc.id} has no versions`);
  return last;
}

export function versionOf(doc: DocumentRecord, version: number): DocumentVersion | null {
  return doc.versions.find((v) => v.version === version) ?? null;
}

/** Whether `actor` may add a version right now (edit right + lock not held by someone else). */
export function lockBlocks(doc: DocumentRecord, actor: DocumentActor): boolean {
  return doc.lock !== null && doc.lock.heldBy !== normalizeEmail(actor.email);
}
