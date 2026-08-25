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
 * Durable {@link MailboxRepo} for one mailbox (one user). The full document is held in memory and
 * written through atomically (temp+rename, 0600), serialized so writes can't interleave. One
 * instance owns one file; the webmail process is the sole writer per mailbox, so no cross-process
 * write races. Attachment BYTES live in the (shared) blob store, not here.
 *
 * SPLIT STORAGE. Message bodies dominate the document — a real 7,702-message mailbox measured 240MB,
 * of which metadata is only a few MB. Keeping bodies in the same file meant that flipping one `read`
 * flag re-serialised and rewrote all 240MB, and opening a conversation does exactly that. So bodies
 * are persisted in a SIDECAR file and rewritten only when a body actually changes; flag-only edits
 * (read/star/move/label/settings) rewrite just the small metadata file. Both files are read back on
 * load and re-joined, so callers still see a fully-populated `body` — this is purely about what gets
 * written, and changes no behaviour.
 *
 * ORDER MATTERS: the sidecar is written BEFORE the metadata. Metadata in the new (body-less) format
 * is only durable once the bodies backing it are, so an interrupted write can never leave metadata
 * pointing at bodies that were never saved. A file still in the legacy inline-body format is read as
 * such and split on its next write, so no migration step is needed.
 */
export class FileMailboxRepo implements MailboxRepo {
  private doc: MailboxDoc | null = null;
  private writeChain: Promise<void> = Promise.resolve();
  /** Whether the sidecar on disk is known to be current (false until this instance writes it). */
  private bodiesWritten = false;

  constructor(private readonly filePath: string) {}

  /** Sidecar holding `{ [messageId]: body }` for this mailbox. */
  private bodiesPath(): string {
    return this.filePath.replace(/\.json$/, '') + '.bodies.json';
  }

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
    const messages = parsed.messages ?? [];
    // Re-join the sidecar. A legacy file still carries its bodies inline, in which case there is no
    // sidecar to read and the inline values stand until the next write splits them out.
    const needsBodies = messages.some((m) => !m.body);
    if (needsBodies) {
      let bodies: Record<string, string> = {};
      try {
        bodies = JSON.parse(await fs.readFile(this.bodiesPath(), 'utf8')) as Record<string, string>;
      } catch (err: unknown) {
        // A MISSING sidecar is only legitimate for a mailbox whose messages have no bodies at all;
        // an unreadable one must fail loud rather than silently serve empty mail.
        if ((err as NodeJS.ErrnoException)?.code !== 'ENOENT') throw err;
      }
      for (const m of messages) {
        if (!m.body) m.body = bodies[m.id] ?? '';
      }
    }
    this.doc = {
      ...emptyDoc(),
      ...parsed,
      messages,
      settings: { ...DEFAULT_SETTINGS, ...parsed.settings },
    };
    return this.doc;
  }

  /**
   * Write the mailbox through.
   *
   * `bodiesChanged` is the whole point: a flag-only edit rewrites just the metadata file, which on a
   * large mailbox is the difference between a few MB and a few hundred. Callers that touch message
   * bodies (receive/send/delete) must pass true.
   */
  private persist(bodiesChanged = false): Promise<void> {
    const snapshot = this.doc;
    const write = this.writeChain.then(async () => {
      if (!snapshot) return;
      await fs.mkdir(dirname(this.filePath), { recursive: true });

      // Bodies FIRST, so metadata never becomes durable ahead of the bodies it refers to. Also
      // written whenever the metadata on disk is still the legacy inline-body format, so the very
      // first write after upgrading splits the file rather than dropping the bodies.
      if (bodiesChanged || !this.bodiesWritten) {
        const bodies: Record<string, string> = {};
        for (const m of snapshot.messages) if (m.body) bodies[m.id] = m.body;
        const bodiesTmp = `${this.bodiesPath()}.tmp`;
        await fs.writeFile(bodiesTmp, JSON.stringify(bodies), { mode: 0o600 });
        await fs.rename(bodiesTmp, this.bodiesPath());
        this.bodiesWritten = true;
      }

      // Metadata carries every field EXCEPT the bodies now living in the sidecar.
      const metadata = {
        ...snapshot,
        messages: snapshot.messages.map(({ body: _body, ...rest }) => rest),
      };
      const tmp = `${this.filePath}.tmp`;
      await fs.writeFile(tmp, JSON.stringify(metadata), { mode: 0o600 });
      await fs.rename(tmp, this.filePath);
    });
    // Keep the chain SETTLED-OK. `.then` on a REJECTED promise skips its callback entirely, so a
    // single failed write (a full disk, a transient EACCES) would turn every subsequent write on
    // this instance into a silent no-op for the rest of the process's lifetime — the user keeps
    // working and nothing is ever persisted again. Swallowing the rejection HERE only affects
    // sequencing; the caller still receives the real failure through `write`.
    this.writeChain = write.then(
      () => undefined,
      () => undefined,
    );
    return write;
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
    const previous = doc.messages.find((m) => m.id === msg.id);
    const bodiesChanged = previous?.body !== msg.body;
    doc.messages = this.upsert(doc.messages, msg);
    await this.persist(bodiesChanged);
  }
  async saveMessages(msgs: readonly StoredMessage[]): Promise<void> {
    if (msgs.length === 0) return;
    const doc = await this.load();
    // Index once instead of a findIndex per item, so a large batch stays linear rather than N*M.
    const position = new Map(doc.messages.map((m, i) => [m.id, i]));
    const next = [...doc.messages];
    let bodiesChanged = false;
    for (const msg of msgs) {
      const idx = position.get(msg.id);
      if (idx === undefined) {
        position.set(msg.id, next.length);
        next.push(msg);
        bodiesChanged = bodiesChanged || Boolean(msg.body);
      } else {
        bodiesChanged = bodiesChanged || next[idx]?.body !== msg.body;
        next[idx] = msg;
      }
    }
    doc.messages = next;
    await this.persist(bodiesChanged); // ONE write for the whole batch
  }
  async getMessage(id: string): Promise<StoredMessage | null> {
    return (await this.load()).messages.find((m) => m.id === id) ?? null;
  }
  async deleteMessage(id: string): Promise<void> {
    const doc = await this.load();
    const had = doc.messages.some((m) => m.id === id && Boolean(m.body));
    doc.messages = doc.messages.filter((m) => m.id !== id);
    await this.persist(had); // drop the body from the sidecar too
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
