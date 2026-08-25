import { promises as fs } from 'node:fs';
import { dirname, join } from 'node:path';
import type { CrmContact, CrmTag } from '../../domain/contact';
import type { Conversation } from '../../domain/conversation';
import type { CrmMessage } from '../../domain/message';
import type { Deal, Pipeline, PipelineStage } from '../../domain/pipeline';
import type { CrmRepo, EntityRepo } from '../../ports/outbound/repositories';

/**
 * Durable, mtime-aware keyed JSON store: an in-memory Map hydrated from a file, written through
 * (serialized, atomic temp+rename, 0600). Reads re-hydrate when the file's mtime changes, so a
 * SEPARATE process that only reads sees writes made by another process without a restart. Single
 * writer per file is assumed. Mirrors the tasks/identity-directory stores.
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
        // The file genuinely does not exist yet (fresh install) — an empty store is correct.
        this.cache = this.cache ?? new Map();
        return this.cache;
      }
      // Any OTHER stat failure (EACCES, EIO, …) must NOT be treated as "empty store" — fail loud.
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

class FileEntityRepo<T extends { id: string }> implements EntityRepo<T> {
  private readonly store: JsonKeyedStore<T>;

  constructor(filePath: string) {
    this.store = new JsonKeyedStore<T>(filePath, (item) => item.id);
  }
  save(item: T): Promise<void> {
    return this.store.put(item);
  }
  get(id: string): Promise<T | null> {
    return this.store.byKey(id);
  }
  list(): Promise<T[]> {
    return this.store.values();
  }
  delete(id: string): Promise<void> {
    return this.store.remove(id);
  }
}

/**
 * Durable CrmRepo. One JSON file per collection under <dir>/. Pair with RandomIds — sequential ids
 * restart at 1 on reboot and collide with persisted records.
 */
export class FileCrmRepo implements CrmRepo {
  readonly contacts: EntityRepo<CrmContact>;
  readonly tags: EntityRepo<CrmTag>;
  readonly conversations: EntityRepo<Conversation>;
  readonly messages: EntityRepo<CrmMessage>;
  readonly pipelines: EntityRepo<Pipeline>;
  readonly stages: EntityRepo<PipelineStage>;
  readonly deals: EntityRepo<Deal>;

  constructor(dir: string) {
    this.contacts = new FileEntityRepo<CrmContact>(join(dir, 'contacts.json'));
    this.tags = new FileEntityRepo<CrmTag>(join(dir, 'tags.json'));
    this.conversations = new FileEntityRepo<Conversation>(join(dir, 'conversations.json'));
    this.messages = new FileEntityRepo<CrmMessage>(join(dir, 'messages.json'));
    this.pipelines = new FileEntityRepo<Pipeline>(join(dir, 'pipelines.json'));
    this.stages = new FileEntityRepo<PipelineStage>(join(dir, 'stages.json'));
    this.deals = new FileEntityRepo<Deal>(join(dir, 'deals.json'));
  }
}
