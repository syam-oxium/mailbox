import { promises as fs } from 'node:fs';
import { dirname, join } from 'node:path';
import type { DriveNode } from '../../domain/node';
import type { ShareLink } from '../../domain/share';
import type { DriveRepo, DriveShareStore, QuotaOverrideStore } from '../../ports/outbound/ports';

/**
 * Durable, mtime-aware keyed JSON store: an in-memory Map hydrated from a file, written through
 * (serialized, atomic temp+rename, 0600). Reads re-hydrate on mtime change — that is what lets the
 * admin console and webmail share these files live across processes. Mirrors the
 * tasks/documents/e-stamping services' JsonKeyedStore, plus `remove` (trash emptying needs it).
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
  async remove(key: string): Promise<void> {
    const map = await this.load();
    if (!map.delete(key)) return;
    await this.persist(map);
  }
  async byKey(key: string): Promise<T | null> {
    return (await this.load()).get(key) ?? null;
  }
  async values(): Promise<T[]> {
    return [...(await this.load()).values()];
  }
}

/** Durable DriveRepo: <dir>/drive-nodes.json keyed by id; owner scoping filters in memory. */
export class FileDriveRepo implements DriveRepo {
  private readonly store: JsonKeyedStore<DriveNode>;
  constructor(dir: string) {
    this.store = new JsonKeyedStore(join(dir, 'drive-nodes.json'), (n) => n.id);
  }
  save(node: DriveNode): Promise<void> {
    return this.store.put(node);
  }
  get(id: string): Promise<DriveNode | null> {
    return this.store.byKey(id);
  }
  async listByOwner(ownerEmail: string): Promise<DriveNode[]> {
    const lower = ownerEmail.toLowerCase();
    return (await this.store.values()).filter((n) => n.ownerEmail === lower);
  }
  all(): Promise<DriveNode[]> {
    return this.store.values();
  }
  delete(id: string): Promise<void> {
    return this.store.remove(id);
  }
}

interface StoredOverride {
  orgId: string;
  quotaBytes: number;
}

/** Durable admin quota pins: <dir>/quota-overrides.json keyed by org id. */
export class FileQuotaOverrideStore implements QuotaOverrideStore {
  private readonly store: JsonKeyedStore<StoredOverride>;
  constructor(dir: string) {
    this.store = new JsonKeyedStore(join(dir, 'quota-overrides.json'), (o) => o.orgId);
  }
  async all(): Promise<Record<string, number>> {
    const rows = await this.store.values();
    return Object.fromEntries(rows.map((r) => [r.orgId, r.quotaBytes]));
  }
  async set(orgId: string, quotaBytes: number | null): Promise<void> {
    if (quotaBytes === null) await this.store.remove(orgId);
    else await this.store.put({ orgId, quotaBytes });
  }
}

/**
 * Durable share links: <dir>/drive-shares.json keyed by link id. Token lookup scans the values —
 * one link per share is a handful of rows, and the map is already in memory.
 */
export class FileDriveShareStore implements DriveShareStore {
  private readonly store: JsonKeyedStore<ShareLink>;
  constructor(dir: string) {
    this.store = new JsonKeyedStore(join(dir, 'drive-shares.json'), (l) => l.id);
  }
  save(link: ShareLink): Promise<void> {
    return this.store.put(link);
  }
  get(id: string): Promise<ShareLink | null> {
    return this.store.byKey(id);
  }
  async findByToken(token: string): Promise<ShareLink | null> {
    return (await this.store.values()).find((l) => l.token === token) ?? null;
  }
  async listByOwner(ownerEmail: string): Promise<ShareLink[]> {
    const lower = ownerEmail.toLowerCase();
    return (await this.store.values()).filter((l) => l.ownerEmail === lower);
  }
  delete(id: string): Promise<void> {
    return this.store.remove(id);
  }
}
