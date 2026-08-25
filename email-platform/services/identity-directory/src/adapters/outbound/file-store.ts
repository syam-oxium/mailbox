import { promises as fs } from 'node:fs';
import { dirname } from 'node:path';
import type { OrganizationId } from '@email-platform/domain-core';
import { isSuperAdmin, type User } from '../../domain/user';
import type { OrgUnit } from '../../domain/org-unit';
import type { DomainRegistration } from '../../domain/domain-registration';
import {
  DEFAULT_ORGANIZATION,
  DEFAULT_ORGANIZATION_ID,
  type Organization,
  type OrganizationProfile,
} from '../../domain/organization';
import type {
  DomainRepository,
  OrganizationRepository,
  OrgUnitRepository,
  UserRepository,
} from '../../ports/outbound/repositories';

/**
 * Durable, mtime-aware keyed JSON store: an in-memory Map hydrated from a file, written through
 * (serialized, atomic temp+rename, 0600). Reads re-hydrate when the file's mtime changes, so a
 * SEPARATE process that only reads (webmail) sees writes made by another process (admin) without a
 * restart — the property that makes "provision in admin, log in on webmail" work against one shared
 * data directory. Single-writer per file is assumed (admin owns identity writes).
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
      // Any OTHER stat failure (EACCES, EIO, …) must NOT be treated as "empty store": callers like
      // startDomainVerification key idempotency off "does this record exist?", so a silent empty map
      // would make them regenerate security-critical material (tokens, DKIM keys). Fail loud instead.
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

export class FileUserRepository implements UserRepository {
  private readonly store: JsonKeyedStore<User>;
  constructor(filePath: string) {
    this.store = new JsonKeyedStore(filePath, (u) => u.id);
  }
  save(user: User): Promise<void> {
    return this.store.put(user);
  }
  findById(id: string): Promise<User | null> {
    return this.store.byKey(id);
  }
  async findByEmail(email: string): Promise<User | null> {
    const lower = email.toLowerCase();
    return (await this.store.values()).find((u) => u.email.toLowerCase() === lower) ?? null;
  }
  list(): Promise<User[]> {
    return this.store.values();
  }
  async countSuperAdmins(): Promise<number> {
    return (await this.store.values()).filter(isSuperAdmin).length;
  }
}

export class FileOrgUnitRepository implements OrgUnitRepository {
  private readonly store: JsonKeyedStore<OrgUnit>;
  constructor(filePath: string) {
    this.store = new JsonKeyedStore(filePath, (o) => o.id);
  }
  save(unit: OrgUnit): Promise<void> {
    return this.store.put(unit);
  }
  get(id: string): Promise<OrgUnit | null> {
    return this.store.byKey(id);
  }
  all(): Promise<OrgUnit[]> {
    return this.store.values();
  }
}

export class FileDomainRepository implements DomainRepository {
  private readonly store: JsonKeyedStore<DomainRegistration>;
  constructor(filePath: string) {
    this.store = new JsonKeyedStore(filePath, (r) => r.domain.toLowerCase());
  }
  save(reg: DomainRegistration): Promise<void> {
    return this.store.put(reg);
  }
  get(domain: string): Promise<DomainRegistration | null> {
    return this.store.byKey(domain.toLowerCase());
  }
  all(): Promise<DomainRegistration[]> {
    return this.store.values();
  }
}

/**
 * Durable, mtime-aware store for the deployment's organisations — a keyed JSON array like the other
 * repositories. Also owns the migration off the pre-multi-org layout: when a legacy single-profile
 * file (org-profile.json, one JSON object) is provided, its content is served as the DEFAULT
 * organisation until a saved default supersedes it — so an existing deployment keeps its name,
 * signature template, and documents with no explicit migration step, and the legacy file is never
 * written again. Writes are atomic (temp+rename, 0600); single-writer per file is assumed.
 */
export class FileOrganizationRepository implements OrganizationRepository {
  private readonly store: JsonKeyedStore<Organization>;
  /** Cached legacy default org ([] = no legacy file). The legacy file is frozen, so cache forever. */
  private legacy: Organization[] | null = null;

  constructor(
    filePath: string,
    private readonly legacyProfilePath?: string,
  ) {
    this.store = new JsonKeyedStore(filePath, (o) => o.id);
  }

  private async loadLegacy(): Promise<Organization[]> {
    if (this.legacy) return this.legacy;
    if (!this.legacyProfilePath) return (this.legacy = []);
    try {
      const raw = await fs.readFile(this.legacyProfilePath, 'utf8');
      const parsed = JSON.parse(raw) as Partial<OrganizationProfile>;
      const stat = await fs.stat(this.legacyProfilePath);
      this.legacy = [
        {
          ...DEFAULT_ORGANIZATION,
          ...parsed,
          documents: parsed.documents ?? [],
          id: DEFAULT_ORGANIZATION_ID,
          // Best available creation signal for a record that never carried one.
          createdAt: stat.mtime.toISOString(),
        },
      ];
    } catch (err: unknown) {
      if ((err as NodeJS.ErrnoException)?.code !== 'ENOENT') throw err;
      this.legacy = [];
    }
    return this.legacy;
  }

  save(org: Organization): Promise<void> {
    return this.store.put(org);
  }

  async get(id: OrganizationId): Promise<Organization | null> {
    const stored = await this.store.byKey(id);
    if (stored) return stored;
    if (id === DEFAULT_ORGANIZATION_ID) return (await this.loadLegacy())[0] ?? null;
    return null;
  }

  async all(): Promise<Organization[]> {
    const stored = await this.store.values();
    // A saved default org supersedes the legacy profile; until then the legacy content stands in.
    if (stored.some((o) => o.id === DEFAULT_ORGANIZATION_ID)) return stored;
    return [...(await this.loadLegacy()), ...stored];
  }

  /**
   * Delete a stored organisation. The service layer forbids deleting the default organisation, so
   * the legacy-profile fallback (which only ever materialises the default) can never resurrect a
   * deleted record here.
   */
  remove(id: OrganizationId): Promise<void> {
    return this.store.remove(id);
  }
}
