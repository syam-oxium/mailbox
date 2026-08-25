import { promises as fs } from 'node:fs';
import { dirname, join } from 'node:path';
import type { InboundStore, DispositionLogEntry } from '../../ports/outbound/ports';
import type { QuarantineEntry } from '../../domain/quarantine';
import type { Disposition } from '../../domain/disposition';

/**
 * Durable, mtime-aware keyed JSON store. Mirrors identity-directory's JsonKeyedStore: write-through
 * with atomic temp+rename at mode 0600, writes serialized on a chain, reads re-hydrated when the
 * file mtime changes (so a separate reader process sees this writer's changes without a restart).
 * ENOENT reads as an empty store (fresh install); any OTHER read error or corrupt JSON THROWS —
 * silently treating an unreadable quarantine store as empty would drop held mail on the floor.
 * Ctor takes toJson/fromJson hooks so Date fields round-trip as ISO strings (calendar's variant).
 */
class JsonKeyedStore<T, S> {
  private cache: Map<string, T> | null = null;
  private mtimeMs = -1;
  private writeChain: Promise<void> = Promise.resolve();

  constructor(
    private readonly filePath: string,
    private readonly keyOf: (item: T) => string,
    private readonly toJson: (item: T) => S,
    private readonly fromJson: (row: S) => T,
  ) {}

  private async load(): Promise<Map<string, T>> {
    let stat;
    try {
      stat = await fs.stat(this.filePath);
    } catch (err: unknown) {
      if ((err as NodeJS.ErrnoException)?.code === 'ENOENT') {
        this.cache = this.cache ?? new Map();
        return this.cache;
      }
      throw err;
    }
    if (this.cache && stat.mtimeMs === this.mtimeMs) return this.cache;
    const raw = await fs.readFile(this.filePath, 'utf8');
    const parsed = JSON.parse(raw) as S[];
    this.cache = new Map(
      (Array.isArray(parsed) ? parsed : []).map((row) => {
        const item = this.fromJson(row);
        return [this.keyOf(item), item] as const;
      }),
    );
    this.mtimeMs = stat.mtimeMs;
    return this.cache;
  }

  private persist(map: Map<string, T>): Promise<void> {
    const rows = [...map.values()].map((item) => this.toJson(item));
    const write = this.writeChain.then(async () => {
      await fs.mkdir(dirname(this.filePath), { recursive: true });
      const tmp = `${this.filePath}.tmp`;
      await fs.writeFile(tmp, JSON.stringify(rows, null, 2), { mode: 0o600 });
      await fs.rename(tmp, this.filePath);
      this.mtimeMs = (await fs.stat(this.filePath)).mtimeMs;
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

  async put(item: T): Promise<void> {
    const map = await this.load();
    map.set(this.keyOf(item), item);
    await this.persist(map);
  }

  async byKey(key: string): Promise<T | null> {
    return (await this.load()).get(key) ?? null;
  }

  async values(): Promise<T[]> {
    return [...(await this.load()).values()];
  }

  async remove(key: string): Promise<void> {
    const map = await this.load();
    if (!map.delete(key)) return;
    await this.persist(map);
  }
}

/** On-disk row shapes: Date fields as ISO strings. */
interface StoredLogEntry extends Omit<DispositionLogEntry, 'at'> {
  at: string;
}
interface StoredQuarantineEntry extends Omit<QuarantineEntry, 'quarantinedAt' | 'reviewedAt'> {
  quarantinedAt: string;
  reviewedAt?: string;
}

const logToJson = (e: DispositionLogEntry): StoredLogEntry => ({ ...e, at: e.at.toISOString() });
const logFromJson = (row: StoredLogEntry): DispositionLogEntry => ({
  ...row,
  at: new Date(row.at),
});
const quarantineToJson = (e: QuarantineEntry): StoredQuarantineEntry => {
  const { quarantinedAt, reviewedAt, ...rest } = e;
  return {
    ...rest,
    quarantinedAt: quarantinedAt.toISOString(),
    ...(reviewedAt ? { reviewedAt: reviewedAt.toISOString() } : {}),
  };
};
const quarantineFromJson = (row: StoredQuarantineEntry): QuarantineEntry => {
  const { quarantinedAt, reviewedAt, ...rest } = row;
  return {
    ...rest,
    quarantinedAt: new Date(quarantinedAt),
    ...(reviewedAt ? { reviewedAt: new Date(reviewedAt) } : {}),
  };
};

/**
 * Durable {@link InboundStore} for the webmail-owned quarantine (SYS-INB-004/006): the disposition
 * log and quarantine entries persist as JSON files under `dir` and survive restarts. Retained
 * message CONTENT lives in the composing app's blob store, referenced by `entry.contentRef` — this
 * store holds metadata only. Pair with RandomIds (sequential ids collide across restarts).
 */
export class FileInboundStore implements InboundStore {
  private readonly log: JsonKeyedStore<DispositionLogEntry, StoredLogEntry>;
  private readonly quarantine: JsonKeyedStore<QuarantineEntry, StoredQuarantineEntry>;

  constructor(dir: string) {
    this.log = new JsonKeyedStore(
      join(dir, 'disposition-log.json'),
      (e) => e.id,
      logToJson,
      logFromJson,
    );
    this.quarantine = new JsonKeyedStore(
      join(dir, 'quarantine.json'),
      (e) => e.id,
      quarantineToJson,
      quarantineFromJson,
    );
  }

  async appendLog(entry: DispositionLogEntry): Promise<void> {
    await this.log.put(entry);
  }

  async searchLog(query: {
    text?: string;
    disposition?: Disposition;
  }): Promise<DispositionLogEntry[]> {
    const text = query.text?.toLowerCase();
    return (await this.log.values()).filter((e) => {
      if (query.disposition && e.disposition !== query.disposition) return false;
      if (text) {
        const hay = `${e.from} ${e.to.join(' ')} ${e.subject} ${e.messageId}`.toLowerCase();
        if (!hay.includes(text)) return false;
      }
      return true;
    });
  }

  async putQuarantine(entry: QuarantineEntry): Promise<void> {
    await this.quarantine.put(entry);
  }

  async getQuarantine(id: string): Promise<QuarantineEntry | null> {
    return this.quarantine.byKey(id);
  }

  async listQuarantine(): Promise<QuarantineEntry[]> {
    return this.quarantine.values();
  }

  async removeQuarantine(id: string): Promise<void> {
    await this.quarantine.remove(id);
  }
}
