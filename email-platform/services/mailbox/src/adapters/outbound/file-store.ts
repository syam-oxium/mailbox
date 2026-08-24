import { promises as fs } from 'node:fs';
import { dirname } from 'node:path';
import type { StoredMessage } from '../../domain/message';
import type { Draft, OutboxEntry } from '../../domain/compose';
import type { Label } from '../../domain/folders';
import type { Rule } from '../../domain/rules';
import { DEFAULT_SETTINGS, type MailboxSettings } from '../../domain/settings';
import type { MailboxRepo } from '../../ports/outbound/ports';

interface MailboxDoc {
  messages: StoredMessage[];
  drafts: Draft[];
  labels: Label[];
  rules: Rule[];
  outbox: OutboxEntry[];
  settings: MailboxSettings;
}

function emptyDoc(): MailboxDoc {
  return {
    messages: [],
    drafts: [],
    labels: [],
    rules: [],
    outbox: [],
    settings: structuredClone(DEFAULT_SETTINGS),
  };
}

/**
 * Durable, single-file {@link MailboxRepo} for one mailbox (one user). The full document is held in
 * memory and written through atomically (temp+rename, 0600) on every mutation, serialized so writes
 * can't interleave. One instance owns one file; the webmail process is the sole writer per mailbox,
 * so no cross-process write races. Attachment BYTES live in the (shared) blob store, not here — this
 * file holds only message metadata, which stays small.
 */
export class FileMailboxRepo implements MailboxRepo {
  private doc: MailboxDoc | null = null;
  private writeChain: Promise<void> = Promise.resolve();

  constructor(private readonly filePath: string) {}

  private async load(): Promise<MailboxDoc> {
    if (this.doc) return this.doc;
    let raw: string;
    try {
      raw = await fs.readFile(this.filePath, 'utf8');
    } catch (err: unknown) {
      // ENOENT means a brand-new mailbox — an empty document is CORRECT. Anything else
      // (EACCES/EIO/…) must FAIL LOUD: silently treating an unreadable file as empty means the
      // very next write persists an empty document over the user's real mail (same fail-loud
      // rationale as identity-directory's JsonKeyedStore).
      if ((err as NodeJS.ErrnoException)?.code === 'ENOENT') {
        this.doc = emptyDoc();
        return this.doc;
      }
      throw err;
    }
    // Corrupt/partial JSON also fails loud (never cached as empty) for the same reason.
    const parsed = JSON.parse(raw) as Partial<MailboxDoc>;
    this.doc = {
      ...emptyDoc(),
      ...parsed,
      settings: { ...DEFAULT_SETTINGS, ...parsed.settings },
    };
    return this.doc;
  }

  private persist(): Promise<void> {
    const snapshot = this.doc;
    this.writeChain = this.writeChain.then(async () => {
      if (!snapshot) return;
      await fs.mkdir(dirname(this.filePath), { recursive: true });
      const tmp = `${this.filePath}.tmp`;
      await fs.writeFile(tmp, JSON.stringify(snapshot, null, 2), { mode: 0o600 });
      await fs.rename(tmp, this.filePath);
    });
    return this.writeChain;
  }

  private upsert<T extends { id: string }>(list: T[], item: T): T[] {
    const idx = list.findIndex((x) => x.id === item.id);
    if (idx === -1) return [...list, item];
    const copy = [...list];
    copy[idx] = item;
    return copy;
  }

  async messages(): Promise<StoredMessage[]> {
    return [...(await this.load()).messages];
  }
  async saveMessage(msg: StoredMessage): Promise<void> {
    const doc = await this.load();
    doc.messages = this.upsert(doc.messages, msg);
    await this.persist();
  }
  async saveMessages(msgs: readonly StoredMessage[]): Promise<void> {
    if (msgs.length === 0) return;
    const doc = await this.load();
    // Index once instead of a findIndex per item, so a large batch stays linear rather than N*M.
    const position = new Map(doc.messages.map((m, i) => [m.id, i]));
    const next = [...doc.messages];
    for (const msg of msgs) {
      const idx = position.get(msg.id);
      if (idx === undefined) {
        position.set(msg.id, next.length);
        next.push(msg);
      } else {
        next[idx] = msg;
      }
    }
    doc.messages = next;
    await this.persist(); // ONE write for the whole batch
  }
  async getMessage(id: string): Promise<StoredMessage | null> {
    return (await this.load()).messages.find((m) => m.id === id) ?? null;
  }
  async deleteMessage(id: string): Promise<void> {
    const doc = await this.load();
    doc.messages = doc.messages.filter((m) => m.id !== id);
    await this.persist();
  }

  async drafts(): Promise<Draft[]> {
    return [...(await this.load()).drafts];
  }
  async saveDraft(draft: Draft): Promise<void> {
    const doc = await this.load();
    doc.drafts = this.upsert(doc.drafts, draft);
    await this.persist();
  }
  async deleteDraft(id: string): Promise<void> {
    const doc = await this.load();
    doc.drafts = doc.drafts.filter((d) => d.id !== id);
    await this.persist();
  }

  async labels(): Promise<Label[]> {
    return [...(await this.load()).labels];
  }
  async saveLabel(label: Label): Promise<void> {
    const doc = await this.load();
    doc.labels = this.upsert(doc.labels, label);
    await this.persist();
  }

  async rules(): Promise<Rule[]> {
    return [...(await this.load()).rules];
  }
  async saveRule(rule: Rule): Promise<void> {
    const doc = await this.load();
    doc.rules = this.upsert(doc.rules, rule);
    await this.persist();
  }

  async outbox(): Promise<OutboxEntry[]> {
    return [...(await this.load()).outbox];
  }
  async saveOutbox(entry: OutboxEntry): Promise<void> {
    const doc = await this.load();
    doc.outbox = this.upsert(doc.outbox, entry);
    await this.persist();
  }

  async getSettings(): Promise<MailboxSettings> {
    return structuredClone((await this.load()).settings);
  }
  async saveSettings(settings: MailboxSettings): Promise<void> {
    const doc = await this.load();
    doc.settings = structuredClone(settings);
    await this.persist();
  }
}
