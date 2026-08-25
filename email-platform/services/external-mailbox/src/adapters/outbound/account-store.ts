import { promises as fs } from 'node:fs';
import { dirname, join } from 'node:path';
import type { ExternalMailAccount } from '../../domain/external-account';
import type { ExternalAccountRepo } from '../../ports/outbound/external-ports';

/** In-memory {@link ExternalAccountRepo} for tests and the demo/local profile. */
export class InMemoryExternalAccountRepo implements ExternalAccountRepo {
  private byId = new Map<string, ExternalMailAccount>();

  async put(account: ExternalMailAccount): Promise<void> {
    this.byId.set(account.id, account);
  }
  async get(id: string): Promise<ExternalMailAccount | null> {
    return this.byId.get(id) ?? null;
  }
  async listByOwner(ownerEmail: string): Promise<ExternalMailAccount[]> {
    return [...this.byId.values()].filter((a) => a.ownerEmail === ownerEmail);
  }
  async remove(id: string): Promise<void> {
    this.byId.delete(id);
  }
}

/** On-disk shape: the only Date field (`createdAt`) becomes an ISO string. */
interface StoredAccount extends Omit<ExternalMailAccount, 'createdAt'> {
  createdAt: string;
}

function toJson(a: ExternalMailAccount): StoredAccount {
  return { ...a, createdAt: a.createdAt.toISOString() };
}
function fromJson(s: StoredAccount): ExternalMailAccount {
  return { ...s, createdAt: new Date(s.createdAt) };
}

/**
 * Durable {@link ExternalAccountRepo}: all accounts in one JSON file
 * (<dir>/external-mail-accounts.json), written atomically (temp + rename, 0600 — the file holds
 * mail passwords). A whole-file read/write is fine here: accounts are few and mutated rarely.
 */
export class FileExternalAccountRepo implements ExternalAccountRepo {
  private readonly filePath: string;
  private writeChain: Promise<void> = Promise.resolve();

  constructor(dir: string) {
    this.filePath = join(dir, 'external-mail-accounts.json');
  }

  private async readAll(): Promise<ExternalMailAccount[]> {
    try {
      const raw = await fs.readFile(this.filePath, 'utf8');
      const list: unknown = JSON.parse(raw);
      return Array.isArray(list) ? list.map((s) => fromJson(s as StoredAccount)) : [];
    } catch (err: unknown) {
      if ((err as NodeJS.ErrnoException)?.code === 'ENOENT') return [];
      throw err;
    }
  }

  private persist(list: ExternalMailAccount[]): Promise<void> {
    const write = this.writeChain.then(async () => {
      await fs.mkdir(dirname(this.filePath), { recursive: true });
      const tmp = `${this.filePath}.tmp`;
      await fs.writeFile(tmp, JSON.stringify(list.map(toJson), null, 2), { mode: 0o600 });
      await fs.rename(tmp, this.filePath);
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

  async put(account: ExternalMailAccount): Promise<void> {
    const list = (await this.readAll()).filter((a) => a.id !== account.id);
    list.push(account);
    await this.persist(list);
  }
  async get(id: string): Promise<ExternalMailAccount | null> {
    return (await this.readAll()).find((a) => a.id === id) ?? null;
  }
  async listByOwner(ownerEmail: string): Promise<ExternalMailAccount[]> {
    return (await this.readAll()).filter((a) => a.ownerEmail === ownerEmail);
  }
  async remove(id: string): Promise<void> {
    const list = await this.readAll();
    const next = list.filter((a) => a.id !== id);
    if (next.length !== list.length) await this.persist(next);
  }
}
