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
  /**
   * Upsert several messages as ONE durable write. A durable adapter rewrites its whole document per
   * write, so saving N messages one at a time costs N full rewrites — this exists so a bulk change
   * (opening a thread marks every unread message read) stays a single write.
   */
  saveMessages(msgs: readonly StoredMessage[]): Promise<void>;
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
 */
export interface AttachmentBlobStore {
  put(
    bytes: Uint8Array,
    meta: { contentType: string; filename: string },
  ): Promise<{ id: string; size: number; sha256: string }>;
  get(
    id: string,
  ): Promise<{ bytes: Uint8Array; contentType: string; filename: string; size: number } | null>;
  delete(id: string): Promise<void>;
}
