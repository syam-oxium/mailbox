import { createHash, randomBytes } from 'node:crypto';
import {
  S3Client,
  PutObjectCommand,
  GetObjectCommand,
  DeleteObjectCommand,
} from '@aws-sdk/client-s3';
import type { AttachmentBlobStore } from '@email-platform/mailbox';

export interface S3BlobStoreConfig {
  bucket: string;
  region: string;
  /** Key prefix within the bucket. Objects are stored at `${prefix}${id}`. */
  prefix?: string;
}

/** The only valid blob id shape (`put` mints `att_<base64url>`); mirrors the file store's guard so a
 * malformed id can never build an object key outside the `${prefix}` namespace. */
const BLOB_ID = /^att_[A-Za-z0-9_-]+$/;

/**
 * S3-backed {@link AttachmentBlobStore} (Doc-1 SYS-MBX-003) so attachment/media bytes are stored
 * durably in a bucket instead of RAM — they survive restarts and don't bloat the box's memory.
 *
 * Ids keep the same opaque, unguessable shape as the in-memory store (`att_` + 24 random bytes) so
 * the serving URL cannot be enumerated. Credentials come from the standard AWS provider chain (an
 * instance IAM role, or AWS_ACCESS_KEY_ID/AWS_SECRET_ACCESS_KEY env), so nothing secret is hardcoded.
 */
export class S3AttachmentBlobStore implements AttachmentBlobStore {
  private readonly s3: S3Client;
  private readonly bucket: string;
  private readonly prefix: string;

  constructor(cfg: S3BlobStoreConfig) {
    this.s3 = new S3Client({ region: cfg.region });
    this.bucket = cfg.bucket;
    this.prefix = cfg.prefix ?? 'attachments/';
  }

  private key(id: string): string {
    if (!BLOB_ID.test(id)) throw new Error('invalid blob id');
    return `${this.prefix}${id}`;
  }

  async put(bytes: Uint8Array, meta: { contentType: string; filename: string; owner?: string }) {
    const id = `att_${randomBytes(24).toString('base64url')}`;
    const body = Uint8Array.from(bytes);
    const sha256 = createHash('sha256').update(body).digest('hex');
    await this.s3.send(
      new PutObjectCommand({
        Bucket: this.bucket,
        Key: this.key(id),
        Body: body,
        ContentType: meta.contentType,
        // S3 user metadata must be US-ASCII; encode so unicode filenames/owners round-trip safely.
        Metadata: {
          filename: encodeURIComponent(meta.filename),
          // Only set `owner` when provided — legacy objects simply lack it (read back as un-owned).
          ...(meta.owner ? { owner: encodeURIComponent(meta.owner) } : {}),
        },
      }),
    );
    return { id, size: body.byteLength, sha256 };
  }

  async get(id: string) {
    if (!BLOB_ID.test(id)) return null;
    try {
      const res = await this.s3.send(
        new GetObjectCommand({ Bucket: this.bucket, Key: this.key(id) }),
      );
      if (!res.Body) return null;
      const bytes = await res.Body.transformToByteArray();
      const encoded = res.Metadata?.filename;
      const encodedOwner = res.Metadata?.owner;
      return {
        bytes,
        contentType: res.ContentType ?? 'application/octet-stream',
        filename: encoded ? decodeURIComponent(encoded) : 'attachment',
        size: bytes.byteLength,
        ...(encodedOwner ? { owner: decodeURIComponent(encodedOwner) } : {}),
      };
    } catch (err: unknown) {
      if (isNotFound(err)) return null;
      throw err;
    }
  }

  async delete(id: string) {
    if (!BLOB_ID.test(id)) return;
    try {
      await this.s3.send(new DeleteObjectCommand({ Bucket: this.bucket, Key: this.key(id) }));
    } catch (err: unknown) {
      if (!isNotFound(err)) throw err;
    }
  }
}

/** S3 signals a missing object as NoSuchKey/NotFound (or a 404 status). */
function isNotFound(err: unknown): boolean {
  const e = err as { name?: string; Code?: string; $metadata?: { httpStatusCode?: number } };
  return (
    e?.name === 'NoSuchKey' ||
    e?.name === 'NotFound' ||
    e?.Code === 'NoSuchKey' ||
    e?.$metadata?.httpStatusCode === 404
  );
}
