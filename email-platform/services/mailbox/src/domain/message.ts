/**
 * Attachment metadata (Doc-1 SYS-MBX-003). Only metadata rides on messages; the raw bytes live
 * behind the AttachmentBlobStore port. `contentType` is the ORIGINAL declared MIME — the serving
 * layer decides what is safe to render inline, never the domain. The {filename, sha256, size} triple
 * mirrors the inbound-security attachment shape so the two stay interoperable.
 */
export interface AttachmentMeta {
  id: string; // opaque, unguessable per-attachment id (used in serving URLs)
  blobId: string; // key into the AttachmentBlobStore
  filename: string;
  contentType: string;
  size: number; // raw byte length
  inline: boolean; // author hint; the serving route still overrides for unsafe types
  sha256: string;
  contentId?: string; // cid: for inline images referenced from the HTML body
}

/** Stored message + flags (Doc-1 SYS-MBX-001/004). */
export interface StoredMessage {
  id: string;
  threadId: string;
  folder: string;
  from: string;
  to: string[];
  subject: string;
  snippet: string;
  body: string;
  receivedAt: string;
  read: boolean;
  starred: boolean;
  labelIds: string[];
  snoozedUntil?: string;
  /** Headers used for threading. */
  messageIdHeader: string;
  references: string[];
  attachments?: AttachmentMeta[];
}

export function hasAttachments(msg: Pick<StoredMessage, 'attachments'>): boolean {
  return (msg.attachments?.length ?? 0) > 0;
}

/** Normalize a subject for thread grouping (strip Re:/Fwd: prefixes). */
export function normalizeSubject(subject: string): string {
  return subject
    .replace(/^(\s*(re|fwd|fw)\s*:\s*)+/i, '')
    .trim()
    .toLowerCase();
}

/**
 * Determine the thread id for a new message: follow References/In-Reply-To to an existing message,
 * else group by normalized subject within recent history, else start a new thread (Doc-1
 * SYS-MBX-004 conversation threading).
 */
export function resolveThreadId(
  msg: { messageIdHeader: string; references: string[]; subject: string },
  existing: StoredMessage[],
): string {
  for (const ref of msg.references) {
    const match = existing.find((m) => m.messageIdHeader === ref);
    if (match) return match.threadId;
  }
  const subj = normalizeSubject(msg.subject);
  if (subj) {
    const match = existing.find((m) => normalizeSubject(m.subject) === subj);
    if (match) return match.threadId;
  }
  return msg.messageIdHeader;
}

export interface Thread {
  threadId: string;
  subject: string;
  messages: StoredMessage[];
  lastActivityAt: string;
  unread: boolean;
  hasAttachment: boolean;
}

export function groupIntoThreads(messages: StoredMessage[]): Thread[] {
  const byThread = new Map<string, StoredMessage[]>();
  for (const m of messages) {
    const arr = byThread.get(m.threadId) ?? [];
    arr.push(m);
    byThread.set(m.threadId, arr);
  }
  const threads: Thread[] = [];
  for (const [threadId, msgs] of byThread) {
    const sorted = [...msgs].sort((a, b) => a.receivedAt.localeCompare(b.receivedAt));
    const last = sorted[sorted.length - 1]!;
    threads.push({
      threadId,
      subject: sorted[0]!.subject,
      messages: sorted,
      lastActivityAt: last.receivedAt,
      unread: sorted.some((m) => !m.read),
      hasAttachment: sorted.some(hasAttachments),
    });
  }
  return threads.sort((a, b) => b.lastActivityAt.localeCompare(a.lastActivityAt));
}
