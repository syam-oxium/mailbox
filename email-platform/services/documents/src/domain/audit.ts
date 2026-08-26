/**
 * SYS-DOC-004 — Per-document append-only audit trail. Every state change is recorded with the
 * acting principal (a user email, or `signer:<email>` for token-authenticated external signers).
 */

export type AuditAction =
  | 'created'
  | 'version_added'
  | 'renamed'
  | 'shared'
  | 'unshared'
  | 'locked'
  | 'unlocked'
  | 'approval_requested'
  | 'approval_approved'
  | 'approval_rejected'
  | 'signature_requested'
  | 'signature_viewed'
  | 'signed'
  | 'sign_declined'
  | 'signature_cancelled'
  | 'reminder_sent'
  | 'completed_sealed'
  | 'seal_failed'
  | 'deleted';

export interface AuditEvent {
  id: string;
  documentId: string;
  at: string;
  actor: string;
  action: AuditAction;
  detail?: string;
}
