import type { StoredMessage } from '../../domain/message';
import type { Draft, OutboxEntry } from '../../domain/compose';
import type { Label } from '../../domain/folders';
import type { Rule } from '../../domain/rules';
import { DEFAULT_SETTINGS, type MailboxSettings } from '../../domain/settings';
import { randomBytes, createHash, randomUUID } from 'node:crypto';
import type {
  AttachmentBlobStore,
  Clock,
  IdGenerator,
  MailboxRepo,
  OutboundPort,
} from '../../ports/outbound/ports';

export class InMemoryMailboxRepo implements MailboxRepo {
  private msgs = new Map<string, StoredMessage>();
  private draftMap = new Map<string, Draft>();
  private labelMap = new Map<string, Label>();
  private ruleMap = new Map<string, Rule>();
  private outboxMap = new Map<string, OutboxEntry>();
  private settings: MailboxSettings = structuredClone(DEFAULT_SETTINGS);

  async messages() {
    return [...this.msgs.values()];
  }
  async saveMessage(msg: StoredMessage) {
    this.msgs.set(msg.id, msg);
  }
  async getMessage(id: string) {
    return this.msgs.get(id) ?? null;
  }
  async deleteMessage(id: string) {
    this.msgs.delete(id);
  }
  async drafts() {
    return [...this.draftMap.values()];
  }
  async saveDraft(draft: Draft) {
    this.draftMap.set(draft.id, draft);
  }
  async deleteDraft(id: string) {
    this.draftMap.delete(id);
  }
  async labels() {
    return [...this.labelMap.values()];
  }
  async saveLabel(label: Label) {
    this.labelMap.set(label.id, label);
  }
  async rules() {
    return [...this.ruleMap.values()];
  }
  async saveRule(rule: Rule) {
    this.ruleMap.set(rule.id, rule);
  }
  async outbox() {
    return [...this.outboxMap.values()];
  }
  async saveOutbox(entry: OutboxEntry) {
    this.outboxMap.set(entry.id, entry);
  }
  async getSettings() {
    return structuredClone(this.settings);
  }
  async saveSettings(settings: MailboxSettings) {
    this.settings = structuredClone(settings);
  }
}

export type SentEnvelope = Parameters<OutboundPort['send']>[0];

export class CapturingOutbound implements OutboundPort {
  readonly sent: SentEnvelope[] = [];
  async send(envelope: SentEnvelope) {
    this.sent.push(envelope);
  }
}

/**
 * In-memory attachment blob store (SYS-MBX-003). Ids are opaque and unguessable (`att_` + 24 random
 * bytes) — never sequential — so the serving URL cannot be enumerated. Bytes are copied on both put
 * and get so no caller shares a mutable buffer with the store.
 */
export class InMemoryAttachmentBlobStore implements AttachmentBlobStore {
  private blobs = new Map<
    string,
    { bytes: Uint8Array; contentType: string; filename: string; owner?: string }
  >();

  async put(bytes: Uint8Array, meta: { contentType: string; filename: string; owner?: string }) {
    const id = `att_${randomBytes(24).toString('base64url')}`;
    this.blobs.set(id, {
      bytes: Uint8Array.from(bytes),
      contentType: meta.contentType,
      filename: meta.filename,
      ...(meta.owner ? { owner: meta.owner } : {}),
    });
    const sha256 = createHash('sha256').update(bytes).digest('hex');
    return { id, size: bytes.byteLength, sha256 };
  }

  async get(id: string) {
    const b = this.blobs.get(id);
    return b
      ? {
          bytes: Uint8Array.from(b.bytes),
          contentType: b.contentType,
          filename: b.filename,
          size: b.bytes.byteLength,
          ...(b.owner ? { owner: b.owner } : {}),
        }
      : null;
  }

  async delete(id: string) {
    this.blobs.delete(id);
  }
}

export class SystemClock implements Clock {
  now() {
    return new Date();
  }
}

export class SequentialIds implements IdGenerator {
  private counters = new Map<string, number>();
  next(prefix = 'id') {
    const n = (this.counters.get(prefix) ?? 0) + 1;
    this.counters.set(prefix, n);
    return `${prefix}-${n}`;
  }
}

/**
 * Collision-resistant id generator for PRODUCTION. Ids embed a random UUID so message ids,
 * `messageIdHeader`s, and thread ids stay globally unique across process restarts and across
 * mailboxes. A sequential counter (SequentialIds) is unsafe in a durable deployment: it resets to
 * 1 on every restart, so new ids collide with already-persisted ones — overwriting old messages
 * (they vanish) and merging unrelated conversations into one thread. SequentialIds is kept for
 * deterministic tests only.
 */
export class RandomIds implements IdGenerator {
  next(prefix = 'id') {
    return `${prefix}-${randomUUID()}`;
  }
}
