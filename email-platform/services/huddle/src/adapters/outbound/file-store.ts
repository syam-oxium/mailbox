import { promises as fs } from 'node:fs';
import { dirname, join } from 'node:path';
import { isActive, normalizeHuddle, type Huddle } from '../../domain/huddle';
import { normalizeMeeting, type Meeting } from '../../domain/meeting';
import type { HuddleRepo, MeetingRepo } from '../../ports/outbound/repositories';

/** Bumped when the on-disk shape gains a field a future backfill would need to reason about. */
const HUDDLE_STORE_VERSION = 1;

/**
 * Durable, mtime-aware keyed JSON store: an in-memory Map hydrated from a file, written through
 * (serialized, atomic temp+rename, 0600). Reads re-hydrate when the file's mtime changes, so a
 * SEPARATE process that only reads sees writes made by another process without a restart. Single
 * writer per file is assumed. Mirrors chat's / identity-directory's / tasks' JsonKeyedStore. Huddle
 * carries ISO-string timestamps (no Date fields), so no (de)serialize hooks are needed.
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
}

/**
 * Durable HuddleRepo (huddle plan §3/§5.6). One JSON file per store dir:
 * <dir>/huddles.json (keyed by huddle id) plus a <dir>/huddle-store-version.json sentinel
 * ({ version: 1 }) written on first save so a real backfill can be gated later. `activeForConversation`
 * scans the (small) set of huddles for the live one in a conversation — huddles are short-lived and
 * few, so a scan is fine at this scale; the in-memory index in tests documents the O(1) Postgres shape.
 * Legacy rows are upgraded on read via normalizeHuddle. Survives a restart and is observable across
 * processes via the mtime-aware reload.
 */
export class FileHuddleRepo implements HuddleRepo {
  private readonly huddles: JsonKeyedStore<Huddle>;
  private readonly versionPath: string;
  private versionEnsured: Promise<void> | null = null;

  constructor(dir: string) {
    this.huddles = new JsonKeyedStore(join(dir, 'huddles.json'), (h) => h.id);
    this.versionPath = join(dir, 'huddle-store-version.json');
  }

  /** Write the { version } sentinel once per process if it does not already exist. Idempotent. */
  private ensureVersion(): Promise<void> {
    if (this.versionEnsured) return this.versionEnsured;
    this.versionEnsured = (async () => {
      try {
        await fs.stat(this.versionPath);
        return; // Sentinel already present — nothing to do.
      } catch (err: unknown) {
        if ((err as NodeJS.ErrnoException)?.code !== 'ENOENT') throw err;
      }
      await fs.mkdir(dirname(this.versionPath), { recursive: true });
      const tmp = `${this.versionPath}.tmp`;
      await fs.writeFile(tmp, JSON.stringify({ version: HUDDLE_STORE_VERSION }, null, 2), {
        mode: 0o600,
      });
      await fs.rename(tmp, this.versionPath);
    })();
    return this.versionEnsured;
  }

  async save(h: Huddle): Promise<void> {
    await this.ensureVersion();
    return this.huddles.put(h);
  }

  async get(id: string): Promise<Huddle | null> {
    const raw = await this.huddles.byKey(id);
    return raw ? normalizeHuddle(raw) : null;
  }

  async activeForConversation(conversationId: string): Promise<Huddle | null> {
    const live = (await this.huddles.values())
      .map(normalizeHuddle)
      .filter((h) => h.conversationId === conversationId && isActive(h))
      // Deterministic: newest-started wins if (unexpectedly) two are live at once.
      .sort((a, b) => b.startedAt.localeCompare(a.startedAt) || b.id.localeCompare(a.id));
    return live[0] ?? null;
  }
}

/**
 * Durable MeetingRepo for standalone meetings: `<dir>/meetings.json` keyed by the join code, in the
 * SAME store dir as `huddles.json`. Webmail is the sole writer (create/schedule); the gateway never
 * opens this file — a signed ticket is the join authorization. Same atomic/mtime-aware store, so a
 * lookup after a cross-process write (e.g. webmail cluster) sees fresh data without a restart.
 */
export class FileMeetingRepo implements MeetingRepo {
  private readonly meetings: JsonKeyedStore<Meeting>;

  constructor(dir: string) {
    this.meetings = new JsonKeyedStore(join(dir, 'meetings.json'), (m) => m.code);
  }

  async save(meeting: Meeting): Promise<void> {
    return this.meetings.put(normalizeMeeting(meeting));
  }

  async getByCode(code: string): Promise<Meeting | null> {
    const raw = await this.meetings.byKey(code.trim().toLowerCase());
    return raw ? normalizeMeeting(raw) : null;
  }

  async list(): Promise<Meeting[]> {
    return (await this.meetings.values()).map(normalizeMeeting);
  }
}
