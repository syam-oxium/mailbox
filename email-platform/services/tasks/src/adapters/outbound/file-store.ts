import { promises as fs } from 'node:fs';
import { dirname, join } from 'node:path';
import type { Task } from '../../domain/task';
import type { TaskRepo } from '../../ports/outbound/repositories';

/**
 * Durable, mtime-aware keyed JSON store: an in-memory Map hydrated from a file, written through
 * (serialized, atomic temp+rename, 0600). Reads re-hydrate when the file's mtime changes, so a
 * SEPARATE process that only reads sees writes made by another process without a restart. Single
 * writer per file is assumed. Mirrors identity-directory's JsonKeyedStore.
 */
export class JsonKeyedStore<T> {
  private cache: Map<string, T> | null = null;
  private mtimeMs = -1;
  private writeChain: Promise<void> = Promise.resolve();

  constructor(
    private readonly filePath: string,
    private readonly keyOf: (item: T) => string,
  ) {}

  private async load(): Promise<Map<string, T>> {
    let stat: Awaited<ReturnType<typeof fs.stat>>;
    try {
      stat = await fs.stat(this.filePath);
    } catch (err: unknown) {
      if ((err as NodeJS.ErrnoException)?.code === 'ENOENT') {
        // The file genuinely does not exist yet (fresh install) — an empty store is correct.
        this.cache = this.cache ?? new Map();
        return this.cache;
      }
      // Any OTHER stat failure (EACCES, EIO, …) must NOT be treated as "empty store" — fail loud.
      throw err;
    }
    if (this.cache && stat.mtimeMs === this.mtimeMs) return this.cache;
    // Reads below (EACCES) or a corrupt/partial file (SyntaxError) also propagate for the same reason.
    const raw = await fs.readFile(this.filePath, 'utf8');
    const list: unknown = JSON.parse(raw);
    const map = new Map<string, T>();
    if (Array.isArray(list)) for (const it of list as T[]) map.set(this.keyOf(it), it);
    this.cache = map;
    this.mtimeMs = stat.mtimeMs;
    return this.cache;
  }

  private persist(map: Map<string, T>): Promise<void> {
    const write = this.writeChain.then(async () => {
      await fs.mkdir(dirname(this.filePath), { recursive: true });
      const tmp = `${this.filePath}.tmp`;
      await fs.writeFile(tmp, JSON.stringify([...map.values()], null, 2), { mode: 0o600 });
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
    if (map.delete(key)) await this.persist(map);
  }
}

/**
 * Durable TaskRepo. One JSON file per store dir (<dir>/tasks.json), keyed by task id, holding every
 * owner's tasks; listByOwner filters in memory. Survives a restart and is observable across
 * processes via the mtime-aware reload.
 */
export class FileTaskRepo implements TaskRepo {
  private readonly store: JsonKeyedStore<Task>;
  constructor(dir: string) {
    this.store = new JsonKeyedStore(join(dir, 'tasks.json'), (t) => t.id);
  }
  save(task: Task): Promise<void> {
    return this.store.put(task);
  }
  get(id: string): Promise<Task | null> {
    return this.store.byKey(id);
  }
  async listByOwner(ownerId: string): Promise<Task[]> {
    return (await this.store.values()).filter((t) => t.ownerId === ownerId);
  }
  delete(id: string): Promise<void> {
    return this.store.remove(id);
  }
}
