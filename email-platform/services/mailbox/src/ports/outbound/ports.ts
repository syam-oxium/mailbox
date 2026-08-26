import type { StoredMessage } from '../../domain/message';
import type { Draft, OutboxEntry } from '../../domain/compose';
import type { Label } from '../../domain/folders';
import type { Rule } from '../../domain/rules';
import type { MailboxSettings } from '../../domain/settings';

export interface Clock {
  now(): Date;
}
export interface IdGenerator {
  next(prefix?: string): string;
}

export interface MailboxRepo {
  messages(): Promise<StoredMessage[]>;
  saveMessage(msg: StoredMessage): Promise<void>;
  getMessage(id: string): Promise<StoredMessage | null>;
  deleteMessage(id: string): Promise<void>;

  drafts(): Promise<Draft[]>;
  saveDraft(draft: Draft): Promise<void>;
  deleteDraft(id: string): Promise<void>;

  labels(): Promise<Label[]>;
  saveLabel(label: Label): Promise<void>;

  rules(): Promise<Rule[]>;
  saveRule(rule: Rule): Promise<void>;

  outbox(): Promise<OutboxEntry[]>;
  saveOutbox(entry: OutboxEntry): Promise<void>;

  getSettings(): Promise<MailboxSettings>;
  saveSettings(settings: MailboxSettings): Promise<void>;
}

/** An attachment as it travels to transport — raw bytes, since the SMTP adapter has no blob store. */
export interface OutboundAttachment {
  filename: string;
  contentType: string;
  content: Uint8Array;
  inline?: boolean;
  contentId?: string;
}

export interface OutboundPort {
  send(envelope: {
    from: string;
    to: string[];
    /** Cc recipients — delivered AND shown in the Cc header. */
    cc?: string[];
    /** Bcc recipients — delivered via the envelope only, never written to a header (kept private). */
    bcc?: string[];
    subject: string;
    body: string;
    /**
     * RFC 5322 Message-ID for this message (without angle brackets). Set to the mailbox's own stored
     * `messageIdHeader` so replies from the far side can reference it and thread back correctly.
     */
    messageId?: string;
    /** Message-ID of the message being replied to (In-Reply-To header) — enables conversation threading. */
    inReplyTo?: string;
    /** Full References chain this message belongs to (References header). */
    references?: string[];
    attachments?: OutboundAttachment[];
  }): Promise<void>;
}

/**
 * Content-addressable store for attachment bytes (Doc-1 SYS-MBX-003). Metadata rides on messages;
 * bytes live here behind an opaque, unguessable id.
 *
 * `owner` binds a blob to the user who created it. It is OPTIONAL: mail/calendar/chat blobs resolve
 * their key only from an already-authorized record, so they need no owner. Editor-image blobs, which
 * are served by raw id alone (`/api/images/<id>`), set it so that route can enforce per-user
 * isolation — serving only the actor's own images and never another user's (or a mail/chat) blob.
 * Blobs written before this field existed have no owner and are treated as un-owned.
 */
export interface AttachmentBlobStore {
  put(
    bytes: Uint8Array,
    meta: { contentType: string; filename: string; owner?: string },
  ): Promise<{ id: string; size: number; sha256: string }>;
  get(id: string): Promise<{
    bytes: Uint8Array;
    contentType: string;
    filename: string;
    size: number;
    owner?: string;
  } | null>;
  delete(id: string): Promise<void>;
}
