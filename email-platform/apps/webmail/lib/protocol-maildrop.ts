import type { StoredMessage } from '@email-platform/mailbox';
import { mailboxFor, platform } from '@app/lib/platform';
import { synthesizeRfc822 } from '@app/lib/protocol-rfc822';

/**
 * The POP3 maildrop view of a user's Inbox, serving the protocol daemon's /api/protocol/pop3/*
 * calls. Webmail owns this (not the daemon) because it is the sole mailbox writer and the only
 * process with the blob store — the daemon only speaks the protocol.
 *
 * Caching: a stored message's synthesized RFC 822 text is immutable (id, body, attachments and
 * headers never change after filing), so sizes are cached indefinitely per (owner, id) and raw
 * builds sit in a small byte-bounded LRU. Synthesis is deterministic, so an evicted raw rebuilds
 * to the exact bytes the cached size promised.
 */

const MAILDROP_LIMIT = (() => {
  const n = Number(process.env.POP3_MAILDROP_LIMIT ?? 500);
  return Number.isInteger(n) && n > 0 ? n : 500;
})();

const RAW_CACHE_MAX_BYTES = 32 * 1024 * 1024;

/** UIDL charset guard (RFC 1939 §7): 1–70 printable ASCII characters. */
const UIDL_SAFE = /^[\x21-\x7e]{1,70}$/;

const sizeCache = new Map<string, number>();
const rawCache = new Map<string, Buffer>();
let rawCacheBytes = 0;

function cacheRaw(key: string, raw: Buffer): void {
  const existing = rawCache.get(key);
  if (existing) {
    rawCache.delete(key);
    rawCacheBytes -= existing.byteLength;
  }
  rawCache.set(key, raw);
  rawCacheBytes += raw.byteLength;
  for (const [k, v] of rawCache) {
    if (rawCacheBytes <= RAW_CACHE_MAX_BYTES) break;
    rawCache.delete(k);
    rawCacheBytes -= v.byteLength;
  }
}

async function rawFor(owner: string, msg: StoredMessage): Promise<Buffer> {
  const key = `${owner}:${msg.id}`;
  const cached = rawCache.get(key);
  if (cached) {
    // Delete-then-set moves the key to the back of Map iteration order (LRU discipline).
    rawCache.delete(key);
    rawCache.set(key, cached);
    return cached;
  }
  const raw = await synthesizeRfc822(msg, platform.blobs);
  sizeCache.set(key, raw.byteLength);
  cacheRaw(key, raw);
  return raw;
}

async function inboxSnapshot(owner: string): Promise<StoredMessage[]> {
  const all = await mailboxFor(owner).repo.messages();
  return all
    .filter((m) => m.folder === 'Inbox' && UIDL_SAFE.test(m.id))
    .sort((a, b) =>
      a.receivedAt === b.receivedAt
        ? a.id.localeCompare(b.id)
        : a.receivedAt < b.receivedAt
          ? -1
          : 1,
    )
    .slice(-MAILDROP_LIMIT);
}

/** The maildrop listing: stable ids + exact synthesized sizes, oldest first. */
export async function listMaildrop(
  owner: string,
): Promise<Array<{ id: string; sizeBytes: number }>> {
  const rows: Array<{ id: string; sizeBytes: number }> = [];
  for (const msg of await inboxSnapshot(owner)) {
    const cached = sizeCache.get(`${owner}:${msg.id}`);
    rows.push({ id: msg.id, sizeBytes: cached ?? (await rawFor(owner, msg)).byteLength });
  }
  return rows;
}

/** Full RFC 822 bytes for one message, or null when it is gone (or already trashed). */
export async function fetchMaildropMessage(owner: string, id: string): Promise<Buffer | null> {
  const msg = await mailboxFor(owner).repo.getMessage(id);
  if (!msg || msg.folder === 'Trash') return null;
  return rawFor(owner, msg);
}

/**
 * POP3 DELE commit: move the marked messages to Trash (never a hard delete — the recall-guarded
 * deleteMessage is for Sent-mail undo only, and Trash keeps the action reversible in webmail).
 * One bulk `saveMessages` — a client committing hundreds of deletions must not pay a whole-file
 * rewrite per message (that would overrun the daemon's gateway timeout on big maildrops).
 */
export async function deleteMaildropMessages(
  owner: string,
  ids: readonly string[],
): Promise<number> {
  const repo = mailboxFor(owner).repo;
  const wanted = new Set(ids);
  const trashed = (await repo.messages())
    .filter((m) => wanted.has(m.id) && m.folder !== 'Trash')
    .map((m) => ({ ...m, folder: 'Trash' }));
  if (trashed.length > 0) await repo.saveMessages(trashed);
  return trashed.length;
}
