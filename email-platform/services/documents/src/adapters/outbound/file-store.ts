import { promises as fs } from 'node:fs';
import { dirname, join } from 'node:path';
import { tokenEquals } from './token-compare';
import type { DocumentRecord } from '../../domain/document';
import type { SignatureRequest, Signer } from '../../domain/signature';
import type { AuditEvent } from '../../domain/audit';
import type {
  AuditLog,
  DocumentRepo,
  SignatureRequestRepo,
} from '../../ports/outbound/repositories';

/**
 * Durable, mtime-aware keyed JSON store: an in-memory Map hydrated from a file, written through
 * (serialized, atomic temp+rename, 0600). Reads re-hydrate when the file's mtime changes. Single
 * writer per file is assumed. Mirrors the tasks/chat services' JsonKeyedStore.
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

/** Durable DocumentRepo: <dir>/documents.json keyed by id; listFor filters in memory. */
export class FileDocumentRepo implements DocumentRepo {
  private readonly store: JsonKeyedStore<DocumentRecord>;
  constructor(dir: string) {
    this.store = new JsonKeyedStore(join(dir, 'documents.json'), (d) => d.id);
  }
  save(doc: DocumentRecord): Promise<void> {
    return this.store.put(doc);
  }
  get(id: string): Promise<DocumentRecord | null> {
    return this.store.byKey(id);
  }
  async listFor(email: string): Promise<DocumentRecord[]> {
    return (await this.store.values()).filter(
      (d) => d.ownerId === email || d.shares.some((s) => s.email === email),
    );
  }
  delete(id: string): Promise<void> {
    return this.store.remove(id);
  }
}

/** Durable SignatureRequestRepo: <dir>/signature-requests.json keyed by request id. */
export class FileSignatureRequestRepo implements SignatureRequestRepo {
  private readonly store: JsonKeyedStore<SignatureRequest>;
  constructor(dir: string) {
    this.store = new JsonKeyedStore(join(dir, 'signature-requests.json'), (r) => r.id);
  }
  save(request: SignatureRequest): Promise<void> {
    return this.store.put(request);
  }
  get(id: string): Promise<SignatureRequest | null> {
    return this.store.byKey(id);
  }
  async getByToken(token: string): Promise<{ request: SignatureRequest; signer: Signer } | null> {
    for (const request of await this.store.values()) {
      const signer = request.signers.find((s) => tokenEquals(s.token, token));
      if (signer) return { request, signer };
    }
    return null;
  }
  async listByDocument(documentId: string): Promise<SignatureRequest[]> {
    return (await this.store.values()).filter((r) => r.documentId === documentId);
  }
}

/** Durable append-only audit log: <dir>/audit.json keyed by event id. */
export class FileAuditLog implements AuditLog {
  private readonly store: JsonKeyedStore<AuditEvent>;
  constructor(dir: string) {
    this.store = new JsonKeyedStore(join(dir, 'audit.json'), (e) => e.id);
  }
  append(event: AuditEvent): Promise<void> {
    return this.store.put(event);
  }
  async listByDocument(documentId: string): Promise<AuditEvent[]> {
    return (await this.store.values()).filter((e) => e.documentId === documentId);
  }
}
