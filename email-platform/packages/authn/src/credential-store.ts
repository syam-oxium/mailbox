import { promises as fs } from 'node:fs';
import { dirname } from 'node:path';
import { hashPassword, verifyPassword } from '@email-platform/crypto';

/**
 * Stores per-account password verifiers (scrypt hashes), keyed by lower-cased email. The admin console
 * writes (provisioning / password reset); webmail reads (login). Passwords themselves are never stored.
 */
export interface CredentialStore {
  setPassword(email: string, password: string): Promise<void>;
  verify(email: string, password: string): Promise<boolean>;
  has(email: string): Promise<boolean>;
}

export class InMemoryCredentialStore implements CredentialStore {
  private readonly byEmail = new Map<string, string>();
  async setPassword(email: string, password: string): Promise<void> {
    this.byEmail.set(email.toLowerCase(), await hashPassword(password));
  }
  async verify(email: string, password: string): Promise<boolean> {
    const h = this.byEmail.get(email.toLowerCase());
    return h ? await verifyPassword(password, h) : false;
  }
  async has(email: string): Promise<boolean> {
    return this.byEmail.has(email.toLowerCase());
  }
}

/**
 * File-backed credential store. Writes are atomic (temp+rename, 0600) and serialized within a process;
 * reads are mtime-aware so a different process (webmail) sees writes from the admin process without a
 * restart — essential for "provision in admin, log in on webmail" to work live.
 */
export class FileCredentialStore implements CredentialStore {
  private cache: Map<string, string> | null = null;
  private mtimeMs = -1;
  private writeChain: Promise<void> = Promise.resolve();

  constructor(private readonly filePath: string) {}

  private async load(): Promise<Map<string, string>> {
    try {
      const stat = await fs.stat(this.filePath);
      if (this.cache && stat.mtimeMs === this.mtimeMs) return this.cache;
      const raw = await fs.readFile(this.filePath, 'utf8');
      const obj = JSON.parse(raw) as Record<string, string>;
      this.cache = new Map(Object.entries(obj));
      this.mtimeMs = stat.mtimeMs;
    } catch (err: unknown) {
      if ((err as NodeJS.ErrnoException)?.code !== 'ENOENT') {
        console.error(`[FileCredentialStore] could not read ${this.filePath}:`, err);
      }
      this.cache = this.cache ?? new Map();
    }
    return this.cache;
  }

  private persist(map: Map<string, string>): Promise<void> {
    const write = this.writeChain.then(async () => {
      await fs.mkdir(dirname(this.filePath), { recursive: true });
      const tmp = `${this.filePath}.tmp`;
      await fs.writeFile(tmp, JSON.stringify(Object.fromEntries(map), null, 2), { mode: 0o600 });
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

  async setPassword(email: string, password: string): Promise<void> {
    const map = await this.load();
    map.set(email.toLowerCase(), await hashPassword(password));
    await this.persist(map);
  }

  async verify(email: string, password: string): Promise<boolean> {
    const h = (await this.load()).get(email.toLowerCase());
    return h ? await verifyPassword(password, h) : false;
  }

  async has(email: string): Promise<boolean> {
    return (await this.load()).has(email.toLowerCase());
  }
}
