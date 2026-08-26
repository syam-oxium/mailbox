/**
 * Outbound ports for protocol client access (Doc-1 SYS-PROTO-001/002).
 *
 * The daemon is a stateless protocol edge: every durable read/write behind these ports happens in
 * webmail (the sole mailbox writer) via its secret-gated /api/protocol endpoints. The in-memory
 * adapters exist for tests and local experiments only.
 */

/** One message in the authenticated user's maildrop, as POP3 sees it. */
export interface MaildropMessage {
  /**
   * Stable per-message id, unique within the maildrop and immutable across sessions. Doubles as
   * the UIDL value, so it must be 1–70 printable ASCII characters (0x21–0x7E).
   */
  id: string;
  /** Exact octet count of the RFC 822 text `fetch` returns for this id. */
  sizeBytes: number;
}

/** Read + delete access to a user's maildrop. */
export interface MailStorePort {
  /** The maildrop snapshot for a mailbox (oldest first). */
  list(mailboxId: string): Promise<MaildropMessage[]>;
  /** Full RFC 822 text for one message (CRLF line endings), or null when it no longer exists. */
  fetch(mailboxId: string, id: string): Promise<string | null>;
  /**
   * Durably remove the given messages (the store may implement this as a move to Trash). Called
   * once, from QUIT's UPDATE phase. Returns how many messages were actually removed.
   */
  deleteMany(mailboxId: string, ids: readonly string[]): Promise<number>;
}

/** Verifies submission/retrieval credentials, returning the resolved mailbox id. */
export interface Authenticator {
  verify(user: string, pass: string): Promise<string | null>;
}

/**
 * Per-maildrop exclusive lock (RFC 1939 §4: only one session may hold a maildrop). In-process by
 * design — all POP3 sessions terminate in the one protocol daemon.
 */
export interface MaildropLocks {
  /** True when the lock was acquired; false when another session holds it. */
  acquire(mailboxId: string): boolean;
  release(mailboxId: string): void;
}

/**
 * A submitted message, parsed from client MIME into the shape webmail's send pipeline consumes.
 * Recipients are the SMTP envelope's (authoritative per RFC 5321), bucketed by the To/Cc headers;
 * envelope-only recipients are bcc.
 */
export interface ParsedSubmission {
  /** The authenticated (and therefore actual sending) account. */
  authenticatedUser: string;
  to: string[];
  cc: string[];
  bcc: string[];
  subject: string;
  html?: string;
  text?: string;
  /** Bare Message-ID (no angle brackets) this submission replies to, when the client set one. */
  inReplyTo?: string;
  attachments: Array<{
    filename: string;
    contentType: string;
    contentBase64: string;
    inline: boolean;
    contentId?: string;
  }>;
}

/** Hands a parsed submission to the durable send pipeline (webmail's sendComposed/reply). */
export interface SubmitPort {
  submit(mail: ParsedSubmission): Promise<void>;
}

/**
 * Thrown by a SubmitPort when the submission is permanently unacceptable (validation, size, policy).
 * The SMTP layer maps it to a 5xx so clients do not retry; every other error maps to 451 (retry).
 */
export class SubmissionRejectedError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'SubmissionRejectedError';
  }
}
