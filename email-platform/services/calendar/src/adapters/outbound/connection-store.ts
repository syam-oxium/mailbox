import { promises as fs } from 'node:fs';
import { dirname, join } from 'node:path';
import type { CalendarConnection } from '../../domain/external-calendar';
import type { CalendarConnectionRepo } from '../../ports/outbound/external-ports';

/** In-memory {@link CalendarConnectionRepo} for tests and the demo/local profile. */
export class InMemoryConnectionRepo implements CalendarConnectionRepo {
  private byId = new Map<string, CalendarConnection>();

  async put(connection: CalendarConnection): Promise<void> {
    this.byId.set(connection.id, connection);
  }
  async get(id: string): Promise<CalendarConnection | null> {
    return this.byId.get(id) ?? null;
  }
  async listByOwner(ownerEmail: string): Promise<CalendarConnection[]> {
    return [...this.byId.values()].filter((c) => c.ownerEmail === ownerEmail);
  }
  async remove(id: string): Promise<void> {
    this.byId.delete(id);
  }
}

/** On-disk shape: the only Date field (`createdAt`) becomes an ISO string. */
interface StoredConnection extends Omit<CalendarConnection, 'createdAt'> {
  createdAt: string;
}

function toJson(c: CalendarConnection): StoredConnection {
  return { ...c, createdAt: c.createdAt.toISOString() };
}
function fromJson(s: StoredConnection): CalendarConnection {
  return { ...s, createdAt: new Date(s.createdAt) };
}

/**
 * Durable {@link CalendarConnectionRepo}: all connections in one JSON file (<dir>/calendar-connections.json),
 * written atomically (temp + rename, 0600 — the file holds OAuth tokens). A whole-file read/write is
 * fine here: connections are few (a handful per user) and mutated rarely.
 */
export class FileConnectionRepo implements CalendarConnectionRepo {
  private readonly filePath: string;
  private writeChain: Promise<void> = Promise.resolve();

  constructor(dir: string) {
    this.filePath = join(dir, 'calendar-connections.json');
  }

  private async readAll(): Promise<CalendarConnection[]> {
    try {
      const raw = await fs.readFile(this.filePath, 'utf8');
      const list: unknown = JSON.parse(raw);
      return Array.isArray(list) ? list.map((s) => fromJson(s as StoredConnection)) : [];
    } catch (err: unknown) {
      if ((err as NodeJS.ErrnoException)?.code === 'ENOENT') return [];
      throw err;
    }
  }

  private persist(list: CalendarConnection[]): Promise<void> {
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

  async put(connection: CalendarConnection): Promise<void> {
    const list = (await this.readAll()).filter((c) => c.id !== connection.id);
    list.push(connection);
    await this.persist(list);
  }
  async get(id: string): Promise<CalendarConnection | null> {
    return (await this.readAll()).find((c) => c.id === id) ?? null;
  }
  async listByOwner(ownerEmail: string): Promise<CalendarConnection[]> {
    return (await this.readAll()).filter((c) => c.ownerEmail === ownerEmail);
  }
  async remove(id: string): Promise<void> {
    const list = await this.readAll();
    const next = list.filter((c) => c.id !== id);
    if (next.length !== list.length) await this.persist(next);
  }
}
