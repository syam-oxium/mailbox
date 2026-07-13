import { createHash, randomBytes } from 'node:crypto';
import { promises as fs } from 'node:fs';
import { join } from 'node:path';
import type { StampBlobStore, StoredStampBlob } from '../../ports/outbound/repositories';

/** Blob keys are minted here and must stay path-safe: reject anything else on read/delete. */
const BLOB_ID = /^stampblob_[A-Za-z0-9_-]+$/;

interface SidecarMeta {
  contentType: string;
  filename: string;
}

/**
 * Durable e-stamp document bytes on disk (mirrors the documents service's blob store): content at
 * <dir>/<id>.bin plus a <id>.json sidecar. Ids are opaque and unguessable; writes are atomic
 * (temp + rename, 0600); ids are validated against a strict charset before filesystem access.
 */
export class FileStampBlobStore implements StampBlobStore {
  constructor(private readonly dir: string) {}

  async put(
    bytes: Uint8Array,
    meta: { contentType: string; filename: string },
  ): Promise<{ id: string; size: number; sha256: string }> {
    const id = `stampblob_${randomBytes(18).toString('base64url')}`;
    await fs.mkdir(this.dir, { recursive: true });
    const sidecar: SidecarMeta = {
      contentType: meta.contentType,
      filename: meta.filename.slice(0, 255),
    };
    const binPath = join(this.dir, `${id}.bin`);
    const tmpBin = `${binPath}.tmp`;
    await fs.writeFile(tmpBin, bytes, { mode: 0o600 });
    await fs.rename(tmpBin, binPath);
    const metaPath = join(this.dir, `${id}.json`);
    const tmpMeta = `${metaPath}.tmp`;
    await fs.writeFile(tmpMeta, JSON.stringify(sidecar), { mode: 0o600 });
    await fs.rename(tmpMeta, metaPath);
    return {
      id,
      size: bytes.byteLength,
      sha256: createHash('sha256').update(bytes).digest('hex'),
    };
  }

  async get(id: string): Promise<StoredStampBlob | null> {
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
