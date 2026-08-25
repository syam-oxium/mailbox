import { promises as fs } from 'node:fs';
import { dirname, join } from 'node:path';
import type { NotificationPrefs } from '../../domain/preferences';
import { normalizeEmail } from '../../domain/preferences';
import type { PrefsRepo } from '../../ports/outbound/ports';

/**
 * Durable, mtime-aware keyed JSON store: an in-memory Map hydrated from a file, written through
 * (serialized, atomic temp+rename, 0600). Reads re-hydrate on mtime change, so a preference saved by
 * one process is visible to another without a restart. Mirrors the drive/tasks/documents stores.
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

  async get(key: string): Promise<T | null> {
    return (await this.load()).get(key) ?? null;
  }

  async put(item: T): Promise<void> {
    const map = await this.load();
    map.set(this.keyOf(item), item);
    await this.persist(map);
  }
}

/**
 * Durable per-account notification preferences (`<dir>/notification-prefs.json`). Keyed by the
 * normalized account email so a "Don't ask again" survives restarts and follows the user to every
 * device they sign in from.
 */
export class FilePrefsRepo implements PrefsRepo {
  private readonly store: JsonKeyedStore<NotificationPrefs>;

  constructor(dir: string) {
    this.store = new JsonKeyedStore(join(dir, 'notification-prefs.json'), (p) =>
      normalizeEmail(p.email),
    );
  }

  async get(email: string): Promise<NotificationPrefs | null> {
    return this.store.get(normalizeEmail(email));
  }

  async put(prefs: NotificationPrefs): Promise<void> {
    await this.store.put({ ...prefs, email: normalizeEmail(prefs.email) });
  }
}
