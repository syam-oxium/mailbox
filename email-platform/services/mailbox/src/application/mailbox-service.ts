import { NotFoundError, PermissionDeniedError, ValidationError } from '@email-platform/domain-core';
import {
  groupIntoThreads,
  hasAttachments,
  resolveThreadId,
  type AttachmentMeta,
  type StoredMessage,
  type Thread,
} from '../domain/message';
import { applyRules, type Rule } from '../domain/rules';
import {
  canUndo,
  dueForRelease,
  queueForSend,
  type ConfidentialOptions,
  type Draft,
  type OutboxEntry,
} from '../domain/compose';
import { parseQuery, matchesQuery } from '../domain/search';
import { findInlineImageRefs, rewriteInlineImageSrc } from '../domain/inline-images';
import { validateLabelTree, type Label } from '../domain/folders';
import { vacationActive, type Signature } from '../domain/settings';
import type {
  AttachmentBlobStore,
  Clock,
  IdGenerator,
  MailboxRepo,
  OutboundAttachment,
  OutboundPort,
} from '../ports/outbound/ports';

export interface InboundDelivery {
  from: string;
  to: string[];
  subject: string;
  body: string;
  messageIdHeader: string;
  references?: string[];
  receivedAt?: Date;
  attachments?: Array<{
    filename: string;
    contentType: string;
    bytes: Uint8Array;
    inline?: boolean;
    contentId?: string;
  }>;
}

export interface MailboxDeps {
  repo: MailboxRepo;
  clock: Clock;
  ids: IdGenerator;
  outbound: OutboundPort;
  blobs: AttachmentBlobStore;
  owner: string;
}

/** How long after sending a message may the author still recall (undo) it. */
const UNDO_WINDOW_MS = 10 * 60 * 1000;

/** Fail-safe cap on total attachment bytes (matches SEND_LIMIT_BYTES / SYS-NFR-003). */
const MAX_ATTACHMENTS_TOTAL_BYTES = 25 * 1024 * 1024;

/** Content-ID host suffix for embedded inline images. A syntactically valid domain-ish token, no spaces. */
const INLINE_CID_DOMAIN = 'mailbox.local';

/** Parse a `data:image/<type>;base64,<payload>` URL into transport-ready bytes (application-side I/O). */
function parseImageDataUrl(dataUrl: string): { contentType: string; bytes: Uint8Array } | null {
  const match = /^data:(image\/[a-z0-9.+-]+);base64,([\s\S]+)$/i.exec(dataUrl.trim());
  if (!match) return null;
  try {
    const bytes = Uint8Array.from(Buffer.from(match[2]!.replace(/\s+/g, ''), 'base64'));
    if (bytes.byteLength === 0) return null;
    return { contentType: match[1]!.toLowerCase(), bytes };
  } catch {
    return null;
  }
}

/** Hydrate attachment metadata into transport attachments (raw bytes) from the blob store. */
async function hydrateAttachments(
  blobs: AttachmentBlobStore,
  metas: AttachmentMeta[] | undefined,
): Promise<OutboundAttachment[]> {
  if (!metas?.length) return [];
  return Promise.all(
    metas.map(async (a) => {
      const blob = await blobs.get(a.blobId);
      if (!blob) throw new NotFoundError('Attachment content missing');
      return {
        filename: a.filename,
        contentType: a.contentType,
        content: blob.bytes,
        inline: a.inline,
        ...(a.contentId ? { contentId: a.contentId } : {}),
      };
    }),
  );
}

export class MailboxService {
  constructor(private readonly deps: MailboxDeps) {}

  /** File an inbound message: thread it, run rules, place it in a folder (Doc-1 SYS-MBX-004/006). */
  async receive(inbound: InboundDelivery): Promise<StoredMessage> {
    const all = await this.deps.repo.messages();
    const receivedAt = (inbound.receivedAt ?? this.deps.clock.now()).toISOString();
    const references = inbound.references ?? [];
    const threadId = resolveThreadId(
      {
        messageIdHeader: inbound.messageIdHeader,
        references,
        subject: inbound.subject,
        from: inbound.from,
        to: inbound.to,
      },
      all,
      this.deps.owner,
    );

    const attachments: AttachmentMeta[] = [];
    for (const a of inbound.attachments ?? []) {
      const { id, size, sha256 } = await this.deps.blobs.put(a.bytes, {
        contentType: a.contentType,
        filename: a.filename,
      });
      attachments.push({
        id,
        blobId: id,
        filename: a.filename,
        contentType: a.contentType,
        size,
        sha256,
        inline: a.inline ?? false,
        ...(a.contentId ? { contentId: a.contentId } : {}),
      });
    }

    let msg: StoredMessage = {
      id: this.deps.ids.next('msg'),
      threadId,
      folder: 'Inbox',
      from: inbound.from,
      to: inbound.to,
      subject: inbound.subject,
      // Tag-strip BEFORE slicing (same as sendComposed) so an HTML body never truncates mid-tag
      // and leaks markup like "<p sty" into the list snippet.
      snippet: inbound.body
        .replace(/<[^>]+>/g, ' ')
        .replace(/\s+/g, ' ')
        .trim()
        .slice(0, 140),
      body: inbound.body,
      receivedAt,
      read: false,
      starred: false,
      labelIds: [],
      messageIdHeader: inbound.messageIdHeader,
      references,
      ...(attachments.length ? { attachments } : {}),
    };

    const rules = await this.deps.repo.rules();
    const effect = applyRules(msg, rules);
    msg = {
      ...msg,
      folder: effect.folder ?? msg.folder,
      labelIds: effect.labelIds,
      read: effect.markRead ? true : msg.read,
      starred: effect.star ? true : msg.starred,
    };
    await this.deps.repo.saveMessage(msg);

    for (const fwd of effect.forwards) {
      await this.deps.outbound.send({
        from: this.deps.owner,
        to: [fwd],
        subject: msg.subject,
        body: msg.body,
      });
    }

    const settings = await this.deps.repo.getSettings();
    if (vacationActive(settings.vacation, this.deps.clock.now())) {
      await this.deps.outbound.send({
        from: this.deps.owner,
        to: [inbound.from],
        subject: settings.vacation.subject,
        body: settings.vacation.message,
      });
    }
    return msg;
  }

  async listFolder(folder: string): Promise<Thread[]> {
    const all = await this.deps.repo.messages();
    const inFolder =
      folder === 'Starred'
        ? all.filter((m) => m.starred && m.folder !== 'Trash')
        : all.filter((m) => m.folder === folder);
    return groupIntoThreads(inFolder);
  }

  async getThread(threadId: string): Promise<Thread> {
    const all = await this.deps.repo.messages();
    const thread = groupIntoThreads(all.filter((m) => m.threadId === threadId))[0];
    if (!thread) throw new NotFoundError('Thread not found');
    return thread;
  }

  private async mutate(
    id: string,
    fn: (m: StoredMessage) => StoredMessage,
  ): Promise<StoredMessage> {
    const m = await this.deps.repo.getMessage(id);
    if (!m) throw new NotFoundError('Message not found');
    const next = fn(m);
    await this.deps.repo.saveMessage(next);
    return next;
  }

  markRead(id: string, read = true): Promise<StoredMessage> {
    return this.mutate(id, (m) => ({ ...m, read }));
  }
  /**
   * Mark many messages read/unread in ONE durable write.
   *
   * Opening a thread marks every unread message in it read. Doing that with `markRead` per message
   * costs one FULL mailbox rewrite each — the document holds message bodies, so that is tens of
   * megabytes rewritten per message, and it is why opening a conversation felt slow. Messages
   * already in the target state are skipped, so re-opening a read thread writes nothing at all.
   */
  async markManyRead(ids: readonly string[], read = true): Promise<void> {
    if (ids.length === 0) return;
    const updated: StoredMessage[] = [];
    for (const id of ids) {
      const m = await this.deps.repo.getMessage(id);
      if (m && m.read !== read) updated.push({ ...m, read });
    }
    if (updated.length > 0) await this.deps.repo.saveMessages(updated);
  }
  star(id: string, starred = true): Promise<StoredMessage> {
    return this.mutate(id, (m) => ({ ...m, starred }));
  }
  /** Star/unstar many messages in ONE durable write — see {@link markManyRead}. */
  async starMany(ids: readonly string[], starred = true): Promise<void> {
    if (ids.length === 0) return;
    const updated: StoredMessage[] = [];
    for (const id of ids) {
      const m = await this.deps.repo.getMessage(id);
      if (m && m.starred !== starred) updated.push({ ...m, starred });
    }
    if (updated.length > 0) await this.deps.repo.saveMessages(updated);
  }
  move(id: string, folder: string): Promise<StoredMessage> {
    return this.mutate(id, (m) => ({ ...m, folder }));
  }
  archive(id: string): Promise<StoredMessage> {
    return this.move(id, 'Archive');
  }
  trash(id: string): Promise<StoredMessage> {
    return this.move(id, 'Trash');
  }
  /**
   * Recall (permanently delete) a just-sent message — the undo-send affordance. Guarded so a client
   * cannot delete arbitrary messages by id: only the owner's OWN message, still in Sent, and within
   * the undo window is removable. Missing ids are a no-op (idempotent); anything else is denied.
   */
  async deleteMessage(id: string): Promise<void> {
    const m = await this.deps.repo.getMessage(id);
    if (!m) return;
    const recallable =
      m.from === this.deps.owner &&
      m.folder === 'Sent' &&
      this.deps.clock.now().getTime() - new Date(m.receivedAt).getTime() <= UNDO_WINDOW_MS;
    if (!recallable) throw new PermissionDeniedError('Message is not recallable');
    await this.deps.repo.deleteMessage(id);
  }
  snooze(id: string, until: Date): Promise<StoredMessage> {
    return this.mutate(id, (m) => ({ ...m, snoozedUntil: until.toISOString(), folder: 'Snoozed' }));
  }
  addLabel(id: string, labelId: string): Promise<StoredMessage> {
    return this.mutate(id, (m) => ({ ...m, labelIds: [...new Set([...m.labelIds, labelId])] }));
  }

  async bulk(
    ids: string[],
    op: (svc: MailboxService, id: string) => Promise<unknown>,
  ): Promise<void> {
    for (const id of ids) await op(this, id);
  }

  // ---- Compose / send (Doc-1 SYS-MBX-002) ----
  async saveDraft(input: Partial<Draft> & { id?: string }): Promise<Draft> {
    const draft: Draft = {
      id: input.id ?? this.deps.ids.next('draft'),
      to: input.to ?? [],
      cc: input.cc ?? [],
      bcc: input.bcc ?? [],
      subject: input.subject ?? '',
      body: input.body ?? '',
      updatedAt: this.deps.clock.now().toISOString(),
      ...(input.attachments?.length ? { attachments: input.attachments } : {}),
    };
    await this.deps.repo.saveDraft(draft);
    return draft;
  }

  /**
   * Send a freshly composed message (Doc-1 SYS-MBX-002). Transmits via the outbound port and files a
   * Sent copy into a new conversation, returning it so the caller can offer an undo (delete). cc/bcc
   * are delivered but kept off the stored To line.
   */
  async sendComposed(input: {
    to: string[];
    cc?: string[];
    bcc?: string[];
    subject: string;
    body: string;
    attachments?: AttachmentMeta[];
  }): Promise<StoredMessage> {
    const to = input.to.filter(Boolean);
    const cc = (input.cc ?? []).filter(Boolean);
    const bcc = (input.bcc ?? []).filter(Boolean);
    // Any recipient field will do: Cc-only and Bcc-only ("undisclosed recipients") messages are
    // valid mail — protocol clients (Thunderbird, iOS Mail) send them routinely.
    if (to.length + cc.length + bcc.length === 0) {
      throw new ValidationError('Add at least one recipient');
    }
    this.assertAttachmentSize(input.attachments);

    const attachments = await hydrateAttachments(this.deps.blobs, input.attachments);
    const { body: outboundBody, inlineAttachments } = await this.buildOutboundBody(input.body);
    const outboundAttachments = [...attachments, ...inlineAttachments];

    // A brand-new compose starts its own conversation — do NOT subject-match into an existing one.
    const messageIdHeader = `${this.deps.ids.next('msg')}@local`;
    const threadId = messageIdHeader;

    await this.deps.outbound.send({
      from: this.deps.owner,
      to,
      ...(cc.length ? { cc } : {}),
      ...(bcc.length ? { bcc } : {}),
      subject: input.subject,
      body: outboundBody,
      // Stamp our Message-ID on the wire so a reply's In-Reply-To points back to this exact message.
      messageId: messageIdHeader,
      ...(outboundAttachments.length ? { attachments: outboundAttachments } : {}),
    });

    const snippet = input.body
      .replace(/<[^>]+>/g, ' ')
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, 140);

    const sent: StoredMessage = {
      id: this.deps.ids.next('msg'),
      threadId,
      folder: 'Sent',
      from: this.deps.owner,
      to,
      subject: input.subject,
      snippet,
      body: input.body,
      receivedAt: this.deps.clock.now().toISOString(),
      read: true,
      starred: false,
      labelIds: [],
      messageIdHeader,
      references: [],
      ...(input.attachments?.length ? { attachments: input.attachments } : {}),
    };
    await this.deps.repo.saveMessage(sent);
    return sent;
  }

  /** Fail-safe defense: reject if total attachment bytes exceed the cap (primary check is the action). */
  private assertAttachmentSize(metas: AttachmentMeta[] | undefined): void {
    const total = (metas ?? []).reduce((sum, a) => sum + a.size, 0);
    if (total > MAX_ATTACHMENTS_TOTAL_BYTES) {
      throw new ValidationError('Attachments exceed the size limit');
    }
  }

  /**
   * Embed inline images so the message renders at EXTERNAL recipients (Doc-1 SYS-MBX-002). Editor images
   * point at our auth-gated `/api/images/<id>` URL, which Zoho/Gmail cannot fetch — so they render blank
   * away from our own webmail. For the OUTBOUND MIME only, we rewrite each such `<img src>` to
   * `cid:<contentId>` and attach the bytes as an inline `cid:` part so the image travels inside the
   * message. Blob refs are hydrated from the blob store; base64 data URIs are decoded in place. Missing
   * blobs are left as-is (no attachment) rather than failing the send. The STORED Sent copy keeps the
   * ORIGINAL body (still `/api/images/<id>`), which our own webmail renders fine — so the caller passes
   * `input.body`, not this rewritten body, to the repository.
   */
  private async buildOutboundBody(
    body: string,
  ): Promise<{ body: string; inlineAttachments: OutboundAttachment[] }> {
    const refs = findInlineImageRefs(body);
    if (refs.length === 0) return { body, inlineAttachments: [] };

    let outboundBody = body;
    const inlineAttachments: OutboundAttachment[] = [];
    let totalBytes = 0;

    for (const ref of refs) {
      let content: Uint8Array | null = null;
      let contentType = 'application/octet-stream';
      let filename = 'image';

      if (ref.kind === 'blob' && ref.blobId) {
        const blob = await this.deps.blobs.get(ref.blobId);
        if (!blob) continue; // Missing blob: leave the src untouched, embed nothing.
        content = blob.bytes;
        contentType = blob.contentType;
        filename = blob.filename || 'image';
      } else if (ref.kind === 'data' && ref.dataUrl) {
        const parsed = parseImageDataUrl(ref.dataUrl);
        if (!parsed) continue;
        content = parsed.bytes;
        contentType = parsed.contentType;
      }
      if (!content) continue;

      totalBytes += content.byteLength;
      if (totalBytes > MAX_ATTACHMENTS_TOTAL_BYTES) {
        throw new ValidationError('Attachments exceed the size limit');
      }

      // Content-ID must be a syntactically valid token with no spaces; the adapter maps it onto `cid`.
      const contentId = `${this.deps.ids.next('img')}@${INLINE_CID_DOMAIN}`;
      inlineAttachments.push({ filename, contentType, content, inline: true, contentId });
      outboundBody = rewriteInlineImageSrc(outboundBody, ref.src, contentId);
    }

    return { body: outboundBody, inlineAttachments };
  }

  /**
   * Reply to / forward from a message within its conversation (Doc-1 SYS-MBX-002). Transmits via the
   * outbound port and files the Sent copy into the SAME thread (carrying the original's references),
   * so the sent message appears inline in the conversation immediately. Returns the stored copy so the
   * caller can offer an undo (delete) affordance.
   */
  async reply(
    originalMessageId: string,
    input: {
      to: string[];
      cc?: string[];
      bcc?: string[];
      subject: string;
      body: string;
      attachments?: AttachmentMeta[];
    },
  ): Promise<StoredMessage> {
    const original = await this.deps.repo.getMessage(originalMessageId);
    if (!original) throw new NotFoundError('Message not found');

    const to = input.to.filter(Boolean);
    const cc = (input.cc ?? []).filter(Boolean);
    const bcc = (input.bcc ?? []).filter(Boolean);
    if (to.length + cc.length + bcc.length === 0) {
      throw new ValidationError('A reply needs at least one recipient');
    }
    this.assertAttachmentSize(input.attachments);

    const attachments = await hydrateAttachments(this.deps.blobs, input.attachments);
    const { body: outboundBody, inlineAttachments } = await this.buildOutboundBody(input.body);
    const outboundAttachments = [...attachments, ...inlineAttachments];

    const messageIdHeader = `${this.deps.ids.next('msg')}@local`;
    const references = [...original.references, original.messageIdHeader];

    await this.deps.outbound.send({
      from: this.deps.owner,
      to,
      ...(cc.length ? { cc } : {}),
      ...(bcc.length ? { bcc } : {}),
      subject: input.subject,
      body: outboundBody,
      // Carry the threading chain so the recipient files this into the same conversation.
      messageId: messageIdHeader,
      inReplyTo: original.messageIdHeader,
      references,
      ...(outboundAttachments.length ? { attachments: outboundAttachments } : {}),
    });

    const snippet = input.body
      .replace(/<[^>]+>/g, ' ')
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, 140);

    const sent: StoredMessage = {
      id: this.deps.ids.next('msg'),
      threadId: original.threadId,
      folder: 'Sent',
      from: this.deps.owner,
      to,
      subject: input.subject,
      snippet,
      body: input.body,
      receivedAt: this.deps.clock.now().toISOString(),
      read: true,
      starred: false,
      labelIds: [],
      messageIdHeader,
      references,
      ...(input.attachments?.length ? { attachments: input.attachments } : {}),
    };
    await this.deps.repo.saveMessage(sent);
    return sent;
  }

  async send(
    draftId: string,
    opts: {
      scheduledAt?: Date;
      undoWindowSeconds?: number;
      confidential?: ConfidentialOptions;
    } = {},
  ): Promise<OutboxEntry> {
    const draft = (await this.deps.repo.drafts()).find((d) => d.id === draftId);
    if (!draft) throw new NotFoundError('Draft not found');
    const entry = queueForSend({
      id: this.deps.ids.next('out'),
      draft,
      now: this.deps.clock.now(),
      ...(opts.scheduledAt ? { scheduledAt: opts.scheduledAt } : {}),
      ...(opts.undoWindowSeconds !== undefined
        ? { undoWindowSeconds: opts.undoWindowSeconds }
        : {}),
      ...(opts.confidential ? { confidential: opts.confidential } : {}),
    });
    await this.deps.repo.saveOutbox(entry);
    return entry;
  }

  async undoSend(outboxId: string): Promise<boolean> {
    const entry = (await this.deps.repo.outbox()).find((e) => e.id === outboxId);
    if (!entry || !canUndo(entry, this.deps.clock.now())) return false;
    await this.deps.repo.saveOutbox({ ...entry, state: 'canceled' });
    return true;
  }

  /** Release due outbox entries to transport and file a copy in Sent (Doc-1 SYS-MBX-002). */
  async processOutbox(): Promise<OutboxEntry[]> {
    const entries = await this.deps.repo.outbox();
    const due = dueForRelease(entries, this.deps.clock.now());
    for (const entry of due) {
      const attachments = await hydrateAttachments(this.deps.blobs, entry.attachments);
      const messageIdHeader = `${entry.id}@local`;
      // Same envelope contract as sendComposed: cc/bcc travel as separate fields (Bcc stays
      // envelope-only at the adapter) and are kept off the stored To line below.
      const cc = (entry.cc ?? []).filter(Boolean);
      const bcc = (entry.bcc ?? []).filter(Boolean);
      await this.deps.outbound.send({
        from: this.deps.owner,
        to: entry.to,
        ...(cc.length ? { cc } : {}),
        ...(bcc.length ? { bcc } : {}),
        subject: entry.subject,
        body: entry.body,
        messageId: messageIdHeader,
        ...(attachments.length ? { attachments } : {}),
      });
      await this.deps.repo.saveOutbox({ ...entry, state: 'released' });
      const now = this.deps.clock.now().toISOString();
      await this.deps.repo.saveMessage({
        id: this.deps.ids.next('msg'),
        threadId: this.deps.ids.next('thr'),
        folder: 'Sent',
        from: this.deps.owner,
        to: entry.to,
        subject: entry.subject,
        snippet: entry.body.slice(0, 140),
        body: entry.body,
        receivedAt: now,
        read: true,
        starred: false,
        labelIds: [],
        messageIdHeader,
        references: [],
        ...(entry.attachments?.length ? { attachments: entry.attachments } : {}),
      });
    }
    return due;
  }

  // ---- Search (Doc-1 SYS-MBX-005) ----
  async search(query: string): Promise<StoredMessage[]> {
    const parsed = parseQuery(query);
    const labels = await this.deps.repo.labels();
    const labelName = (id: string) => labels.find((l) => l.id === id)?.name;
    const all = await this.deps.repo.messages();
    return all.filter(
      (m) =>
        m.folder !== 'Trash' &&
        matchesQuery(m, parsed, { labelName, hasAttachment: hasAttachments(m) }),
    );
  }

  // ---- Labels & rules ----
  async createLabel(name: string, color: string, parentId: string | null = null): Promise<Label> {
    const label: Label = { id: this.deps.ids.next('lbl'), name, color, parentId };
    const labels = [...(await this.deps.repo.labels()), label];
    if (!validateLabelTree(labels)) throw new Error('Invalid label nesting');
    await this.deps.repo.saveLabel(label);
    return label;
  }
  async createRule(rule: Omit<Rule, 'id'>): Promise<Rule> {
    const full: Rule = { ...rule, id: this.deps.ids.next('rule') };
    await this.deps.repo.saveRule(full);
    return full;
  }

  // ---- Signatures (SYS-MBX-007) ----
  /**
   * Create a managed signature (read-modify-write over settings, mirroring createLabel). The id is
   * minted via the injected id generator — never Date.now()/Math.random(). When `makeDefault` is set
   * (or this is the very first signature) it becomes the account default.
   */
  async createSignature(input: {
    name: string;
    html: string;
    fromAddresses?: string[];
    makeDefault?: boolean;
  }): Promise<Signature> {
    const settings = await this.deps.repo.getSettings();
    const signature: Signature = {
      id: this.deps.ids.next('sig'),
      name: input.name.trim(),
      html: input.html,
      fromAddresses: (input.fromAddresses ?? []).map((a) => a.trim()).filter(Boolean),
    };
    const signatures = [...settings.signatures, signature];
    const defaultSignatureId =
      input.makeDefault || settings.signatures.length === 0
        ? signature.id
        : settings.defaultSignatureId;
    await this.deps.repo.saveSettings({ ...settings, signatures, defaultSignatureId });
    return signature;
  }

  /** Patch a signature in place (immutable copy). Missing ids raise NotFoundError. */
  async updateSignature(
    id: string,
    patch: Partial<Pick<Signature, 'name' | 'html' | 'fromAddresses'>>,
  ): Promise<Signature> {
    const settings = await this.deps.repo.getSettings();
    const existing = settings.signatures.find((s) => s.id === id);
    if (!existing) throw new NotFoundError('Signature not found');
    const updated: Signature = {
      ...existing,
      ...(patch.name !== undefined ? { name: patch.name.trim() } : {}),
      ...(patch.html !== undefined ? { html: patch.html } : {}),
      ...(patch.fromAddresses !== undefined
        ? { fromAddresses: patch.fromAddresses.map((a) => a.trim()).filter(Boolean) }
        : {}),
    };
    const signatures = settings.signatures.map((s) => (s.id === id ? updated : s));
    await this.deps.repo.saveSettings({ ...settings, signatures });
    return updated;
  }

  /** Delete a signature; if it was the default, the default clears (or falls to the first remaining). */
  async deleteSignature(id: string): Promise<void> {
    const settings = await this.deps.repo.getSettings();
    const signatures = settings.signatures.filter((s) => s.id !== id);
    let defaultSignatureId = settings.defaultSignatureId;
    if (defaultSignatureId === id) {
      defaultSignatureId = signatures[0]?.id ?? null;
    }
    await this.deps.repo.saveSettings({ ...settings, signatures, defaultSignatureId });
  }

  /** Set the account default signature. `null` clears it; unknown ids raise NotFoundError. */
  async setDefaultSignature(id: string | null): Promise<void> {
    const settings = await this.deps.repo.getSettings();
    if (id !== null && !settings.signatures.some((s) => s.id === id)) {
      throw new NotFoundError('Signature not found');
    }
    await this.deps.repo.saveSettings({ ...settings, defaultSignatureId: id });
  }
}
