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
import { validateLabelTree, type Label } from '../domain/folders';
import { vacationActive } from '../domain/settings';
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
      { messageIdHeader: inbound.messageIdHeader, references, subject: inbound.subject },
      all,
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
      snippet: inbound.body.slice(0, 140),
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
  star(id: string, starred = true): Promise<StoredMessage> {
    return this.mutate(id, (m) => ({ ...m, starred }));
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
    if (to.length === 0) throw new ValidationError('Add at least one recipient');
    this.assertAttachmentSize(input.attachments);

    const attachments = await hydrateAttachments(this.deps.blobs, input.attachments);
    await this.deps.outbound.send({
      from: this.deps.owner,
      to: [...to, ...cc, ...bcc],
      subject: input.subject,
      body: input.body,
      ...(attachments.length ? { attachments } : {}),
    });

    // A brand-new compose starts its own conversation — do NOT subject-match into an existing one.
    const messageIdHeader = `${this.deps.ids.next('msg')}@local`;
    const threadId = messageIdHeader;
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
    if (to.length === 0) throw new ValidationError('A reply needs at least one recipient');
    this.assertAttachmentSize(input.attachments);

    const recipients = [...to, ...cc, ...bcc];
    const attachments = await hydrateAttachments(this.deps.blobs, input.attachments);
    await this.deps.outbound.send({
      from: this.deps.owner,
      to: recipients,
      subject: input.subject,
      body: input.body,
      ...(attachments.length ? { attachments } : {}),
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
      messageIdHeader: `${this.deps.ids.next('msg')}@local`,
      references: [...original.references, original.messageIdHeader],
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
      await this.deps.outbound.send({
        from: this.deps.owner,
        to: entry.to,
        subject: entry.subject,
        body: entry.body,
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
        messageIdHeader: `${entry.id}@local`,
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
}
