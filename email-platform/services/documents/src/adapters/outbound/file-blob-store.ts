import { createHash, randomBytes } from 'node:crypto';
import { promises as fs } from 'node:fs';
import { join } from 'node:path';
import type { DocumentBlobStore, StoredBlob } from '../../ports/outbound/repositories';

/** Blob keys are minted here and must stay path-safe: reject anything else on read/delete. */
const BLOB_ID = /^docblob_[A-Za-z0-9_-]+$/;

interface SidecarMeta {
  contentType: string;
  filename: string;
}

/**
 * Durable document bytes on disk (mirrors the mailbox FileAttachmentBlobStore): content bytes at
 * <dir>/<id>.bin plus a <id>.json sidecar for metadata. Ids are opaque and unguessable; writes are
 * atomic (temp + rename, 0600). Path traversal is impossible because ids are validated against a
 * strict charset before any filesystem access.
 */
export class FileDocumentBlobStore implements DocumentBlobStore {
  constructor(private readonly dir: string) {}

  async put(
    bytes: Uint8Array,
    meta: { contentType: string; filename: string },
  ): Promise<{ id: string; size: number; sha256: string }> {
    const id = `docblob_${randomBytes(18).toString('base64url')}`;
    await fs.mkdir(this.dir, { recursive: true });
    const binPath = join(this.dir, `${id}.bin`);
    const metaPath = join(this.dir, `${id}.json`);
    const sidecar: SidecarMeta = {
      contentType: meta.contentType,
      filename: meta.filename.slice(0, 255),
    };
    const tmpBin = `${binPath}.tmp`;
    await fs.writeFile(tmpBin, bytes, { mode: 0o600 });
    await fs.rename(tmpBin, binPath);
    const tmpMeta = `${metaPath}.tmp`;
    await fs.writeFile(tmpMeta, JSON.stringify(sidecar), { mode: 0o600 });
    await fs.rename(tmpMeta, metaPath);
    return {
      id,
      size: bytes.byteLength,
      sha256: createHash('sha256').update(bytes).digest('hex'),
    };
  }

  async get(id: string): Promise<StoredBlob | null> {
    if (!BLOB_ID.test(id)) return null;
    try {
      const [bytes, rawMeta] = await Promise.all([
        fs.readFile(join(this.dir, `${id}.bin`)),
        fs.readFile(join(this.dir, `${id}.json`), 'utf8'),
      ]);
      const meta = JSON.parse(rawMeta) as SidecarMeta;
      return {
        bytes: new Uint8Array(bytes),
        contentType: meta.contentType,
        filename: meta.filename,
      };
    } catch (err: unknown) {
      if ((err as NodeJS.ErrnoException)?.code === 'ENOENT') return null;
      throw err;
    }
  }

  async delete(id: string): Promise<void> {
    if (!BLOB_ID.test(id)) return;
    await Promise.all(
      [`${id}.bin`, `${id}.json`].map((name) => fs.rm(join(this.dir, name), { force: true })),
    );
  }
}
