import { promises as fs } from 'node:fs';
import { join } from 'node:path';
import type { OrgDocumentBlobStore } from '../../ports/outbound/repositories';

/**
 * Filesystem blob store for organization document bytes: one file per document at `<dir>/<id>`.
 * Writes are atomic (temp+rename, 0600) after ensuring the directory exists; `get` returns the raw
 * bytes or null when absent; `delete` unlinks and ignores a missing file (ENOENT). Mirrors the
 * atomic-write discipline of FileOrganizationRepository / JsonKeyedStore.
 */
export class FileOrgDocumentBlobStore implements OrgDocumentBlobStore {
  private writeChain: Promise<void> = Promise.resolve();

  constructor(private readonly dir: string) {}

  private pathFor(id: string): string {
    // Defense in depth: ids are service-minted opaque names, but this store must never turn a
    // hostile id into a path escape ('../credentials.json') — a FLAT directory is the contract.
    if (id === '' || id === '.' || id === '..' || id.includes('/') || id.includes('\\')) {
      throw new Error(`Invalid document id: ${JSON.stringify(id)}`);
    }
    return join(this.dir, id);
  }

  put(id: string, bytes: Uint8Array): Promise<void> {
    // Validate before chaining: a rejected write must never poison the shared write chain.
    let target: string;
    try {
      target = this.pathFor(id);
    } catch (err) {
      return Promise.reject(err);
    }
    const write = this.writeChain.then(async () => {
      await fs.mkdir(this.dir, { recursive: true });
      const tmp = `${target}.tmp`;
      await fs.writeFile(tmp, bytes, { mode: 0o600 });
      await fs.rename(tmp, target);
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

  async get(id: string): Promise<Uint8Array | null> {
    try {
      return await fs.readFile(this.pathFor(id));
    } catch (err: unknown) {
      if ((err as NodeJS.ErrnoException)?.code === 'ENOENT') return null;
      // Any OTHER read failure (EACCES, EIO, …) is a real error and must surface, not read as null.
      throw err;
    }
  }

  async delete(id: string): Promise<void> {
    try {
      await fs.unlink(this.pathFor(id));
    } catch (err: unknown) {
      if ((err as NodeJS.ErrnoException)?.code === 'ENOENT') return;
      throw err;
    }
  }
}
