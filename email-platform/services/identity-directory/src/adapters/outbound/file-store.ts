import { promises as fs } from 'node:fs';
import { dirname } from 'node:path';
import { isSuperAdmin, type User } from '../../domain/user';
import type { OrgUnit } from '../../domain/org-unit';
import type { DomainRegistration } from '../../domain/domain-registration';
import { DEFAULT_ORGANIZATION, type OrganizationProfile } from '../../domain/organization';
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
 * Durable, mtime-aware store for the SINGLE organization profile — one JSON object (not a keyed
 * array). Reads merge the on-disk object over DEFAULT_ORGANIZATION so a fresh install or a partial
 * legacy file yields a complete profile. Writes are atomic (temp+rename, 0600). Mirrors
 * JsonKeyedStore's mtime-aware reload + serialized write-chain so a read-only process (webmail)
 * observes another process's (admin) writes without a restart. Single-writer per file is assumed.
 */
export class FileOrganizationRepository implements OrganizationRepository {
  private cache: OrganizationProfile | null = null;
  private mtimeMs = -1;
  private writeChain: Promise<void> = Promise.resolve();

  constructor(private readonly filePath: string) {}

  private async load(): Promise<OrganizationProfile> {
    let stat: Awaited<ReturnType<typeof fs.stat>>;
    try {
      stat = await fs.stat(this.filePath);
    } catch (err: unknown) {
      if ((err as NodeJS.ErrnoException)?.code === 'ENOENT') {
        // No profile saved yet (fresh install) — the defaults are the correct starting point.
        this.cache = this.cache ?? DEFAULT_ORGANIZATION;
        return this.cache;
      }
      // Any OTHER stat failure (EACCES, EIO, …) must fail loud, not masquerade as "no profile".
      throw err;
    }
    if (this.cache && stat.mtimeMs === this.mtimeMs) return this.cache;
    const raw = await fs.readFile(this.filePath, 'utf8');
    const parsed = JSON.parse(raw) as Partial<OrganizationProfile>;
    // Merge over defaults so a partial/legacy object still yields every field.
    this.cache = {
      ...DEFAULT_ORGANIZATION,
      ...parsed,
      documents: parsed.documents ?? DEFAULT_ORGANIZATION.documents,
    };
    this.mtimeMs = stat.mtimeMs;
    return this.cache;
  }

  async get(): Promise<OrganizationProfile> {
    return this.load();
  }

  save(profile: OrganizationProfile): Promise<void> {
    this.writeChain = this.writeChain.then(async () => {
      await fs.mkdir(dirname(this.filePath), { recursive: true });
      const tmp = `${this.filePath}.tmp`;
      await fs.writeFile(tmp, JSON.stringify(profile, null, 2), { mode: 0o600 });
      await fs.rename(tmp, this.filePath);
      this.cache = profile;
      this.mtimeMs = (await fs.stat(this.filePath)).mtimeMs;
    });
    return this.writeChain;
  }
}
