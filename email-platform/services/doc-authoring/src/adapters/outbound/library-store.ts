import { promises as fs } from 'node:fs';
import { dirname, join } from 'node:path';
import type { LibraryItem } from '../../domain/library-item';
import type { LibraryItemRepo } from '../../ports/outbound/repositories';

/**
 * Durable, mtime-aware keyed JSON store: an in-memory Map hydrated from a file, written through
 * (serialized, atomic temp+rename, 0600). Reads re-hydrate on mtime change. Single writer per
 * file. Exact copy of file-store.ts's private JsonKeyedStore (kept private there on purpose).
 */
class JsonKeyedStore<T> {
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
        this.cache = this.cache ?? new Map();
        return this.cache;
      }
      throw err;
    }
    if (this.cache && stat.mtimeMs === this.mtimeMs) return this.cache;
    const raw = await fs.readFile(this.filePath, 'utf8');
    const list: unknown = JSON.parse(raw);
    const map = new Map<string, T>();
    if (Array.isArray(list)) for (const it of list as T[]) map.set(this.keyOf(it), it);
    this.cache = map;
    this.mtimeMs = stat.mtimeMs;
    return this.cache;
  }

  private persist(map: Map<string, T>): Promise<void> {
    this.writeChain = this.writeChain.then(async () => {
      await fs.mkdir(dirname(this.filePath), { recursive: true });
      const tmp = `${this.filePath}.tmp`;
      await fs.writeFile(tmp, JSON.stringify([...map.values()], null, 2), { mode: 0o600 });
      await fs.rename(tmp, this.filePath);
      this.mtimeMs = (await fs.stat(this.filePath)).mtimeMs;
    });
    return this.writeChain;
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

export class FileLibraryItemRepo implements LibraryItemRepo {
  private readonly store: JsonKeyedStore<LibraryItem>;
  constructor(dir: string) {
    this.store = new JsonKeyedStore(join(dir, 'library-items.json'), (i) => i.id);
  }
  save(item: LibraryItem): Promise<void> {
    return this.store.put(item);
  }
  get(id: string): Promise<LibraryItem | null> {
    return this.store.byKey(id);
  }
  async listByOwner(ownerId: string): Promise<LibraryItem[]> {
    return (await this.store.values()).filter((i) => i.ownerId === ownerId);
  }
  delete(id: string): Promise<void> {
    return this.store.remove(id);
  }
}

/** In-memory repo for tests/demo (same contract as the file repo, no durability). */
export class InMemoryLibraryItemRepo implements LibraryItemRepo {
  private items = new Map<string, LibraryItem>();
  async save(item: LibraryItem): Promise<void> {
    this.items.set(item.id, item);
  }
  async get(id: string): Promise<LibraryItem | null> {
    return this.items.get(id) ?? null;
  }
  async listByOwner(ownerId: string): Promise<LibraryItem[]> {
    return [...this.items.values()].filter((i) => i.ownerId === ownerId);
  }
  async delete(id: string): Promise<void> {
    this.items.delete(id);
  }
}
