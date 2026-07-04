import { promises as fs } from 'node:fs';
import { join } from 'node:path';
import { createHash, randomBytes } from 'node:crypto';
import type { AttachmentBlobStore } from '../../ports/outbound/ports';

/**
 * Durable, filesystem-backed {@link AttachmentBlobStore} (Doc-1 SYS-MBX-003) for single-server / self-
 * hosted installs that have no S3 bucket. Bytes survive restarts (they live on the data volume, not in
 * RAM) so inbound attachments are deliverable and never lost.
 *
 * Layout: each blob is two files under `dir` — `<id>` (raw bytes) and `<id>.json` (the contentType +
 * filename sidecar). Ids keep the same opaque, unguessable shape as the in-memory / S3 stores (`att_`
 * + 24 random bytes) so the serving URL cannot be enumerated. Writes are atomic (temp + rename, 0600)
 * so a crash mid-write never leaves a half-written blob; the sidecar is written before the rename of
 * the bytes so a visible `<id>` always has its metadata.
 */
export class FileAttachmentBlobStore implements AttachmentBlobStore {
  constructor(private readonly dir: string) {}

  private path(id: string): string {
    return join(this.dir, id);
  }
  private metaPath(id: string): string {
    return `${this.path(id)}.json`;
  }

  private async writeAtomic(target: string, data: Uint8Array | string): Promise<void> {
    const tmp = `${target}.tmp`;
    await fs.writeFile(tmp, data, { mode: 0o600 });
    await fs.rename(tmp, target);
  }

  async put(
    bytes: Uint8Array,
    meta: { contentType: string; filename: string },
  ): Promise<{ id: string; size: number; sha256: string }> {
    const id = `att_${randomBytes(24).toString('base64url')}`;
    const body = Uint8Array.from(bytes);
    const sha256 = createHash('sha256').update(body).digest('hex');
    await fs.mkdir(this.dir, { recursive: true });
    // Sidecar first, then the bytes: a visible `<id>` always has its `<id>.json` metadata.
    await this.writeAtomic(
      this.metaPath(id),
      JSON.stringify({ contentType: meta.contentType, filename: meta.filename }),
    );
    await this.writeAtomic(this.path(id), body);
    return { id, size: body.byteLength, sha256 };
  }

  async get(
    id: string,
  ): Promise<{ bytes: Uint8Array; contentType: string; filename: string; size: number } | null> {
    try {
      const bytes = await fs.readFile(this.path(id));
      let contentType = 'application/octet-stream';
      let filename = 'attachment';
      try {
        const meta = JSON.parse(await fs.readFile(this.metaPath(id), 'utf8')) as {
          contentType?: string;
          filename?: string;
        };
        contentType = meta.contentType ?? contentType;
        filename = meta.filename ?? filename;
      } catch (err: unknown) {
        if ((err as NodeJS.ErrnoException)?.code !== 'ENOENT') throw err;
      }
      return { bytes: Uint8Array.from(bytes), contentType, filename, size: bytes.byteLength };
    } catch (err: unknown) {
      if ((err as NodeJS.ErrnoException)?.code === 'ENOENT') return null;
      throw err;
    }
  }

  async delete(id: string): Promise<void> {
    await fs.rm(this.path(id), { force: true });
    await fs.rm(this.metaPath(id), { force: true });
  }
}
