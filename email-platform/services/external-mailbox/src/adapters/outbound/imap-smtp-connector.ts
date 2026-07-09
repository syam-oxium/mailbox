import { ImapFlow, type ListResponse } from 'imapflow';
import { simpleParser, type AddressObject } from 'mailparser';
import { createTransport } from 'nodemailer';
import type {
  ExternalAddress,
  ExternalFolder,
  ExternalMailAccount,
  ExternalMessage,
  ExternalMessageSummary,
  OutgoingExternalMail,
} from '../../domain/external-account';
import type { ExternalMailConnector } from '../../ports/outbound/external-ports';

/** RFC 6154 SPECIAL-USE flag for each non-inbox section (what well-behaved servers advertise). */
const SPECIAL_USE: Partial<Record<ExternalFolder, string>> = {
  starred: '\\Flagged',
  sent: '\\Sent',
  drafts: '\\Drafts',
  spam: '\\Junk',
  trash: '\\Trash',
  archive: '\\All',
};

/** Case-insensitive mailbox-name fallbacks for servers that don't advertise SPECIAL-USE. */
const NAME_HINTS: Partial<Record<ExternalFolder, string[]>> = {
  sent: ['sent items', 'sent mail', 'sent messages', 'sent'],
  drafts: ['drafts', 'draft'],
  spam: ['junk e-mail', 'junk email', 'junk', 'spam', 'bulk mail'],
  trash: ['deleted items', 'deleted messages', 'trash', 'bin', 'deleted'],
  archive: ['all mail', 'archive', 'archives'],
};

/** The IMAP mailbox backing a section, or null when the server simply doesn't have one. */
function resolveMailboxPath(boxes: ListResponse[], folder: ExternalFolder): string | null {
  if (folder === 'inbox') return 'INBOX';
  const special = SPECIAL_USE[folder];
  const bySpecialUse = boxes.find((b) => b.specialUse === special);
  if (bySpecialUse) return bySpecialUse.path;
  for (const hint of NAME_HINTS[folder] ?? []) {
    const byName = boxes.find((b) => {
      const leaf = b.path.split(b.delimiter || '/').pop() ?? b.path;
      return leaf.toLowerCase() === hint || b.path.toLowerCase() === hint;
    });
    if (byName) return byName.path;
  }
  return null;
}

/**
 * Map raw socket/protocol failures to a message we can show the user verbatim. Provider errors can
 * leak server internals, so anything unrecognized becomes a generic-but-actionable line.
 */
function friendlyError(err: unknown, account: ExternalMailAccount, host: string): Error {
  const e = err as { authenticationFailed?: boolean; code?: string; responseText?: string };
  if (e?.authenticationFailed || e?.code === 'EAUTH') {
    return new Error(
      account.credentials.method === 'oauth'
        ? 'Sign-in expired — reconnect this account from Settings to grant access again.'
        : 'Sign-in failed — check the address and password. This provider requires an app password, not your normal one.',
    );
  }
  if (e?.code === 'ENOTFOUND' || e?.code === 'EAI_AGAIN') {
    return new Error(`Could not find the mail server ${host} — check the host name.`);
  }
  if (e?.code === 'ECONNREFUSED' || e?.code === 'ETIMEDOUT' || e?.code === 'ESOCKET') {
    return new Error(`Could not reach ${host} — check the port and your network/firewall.`);
  }
  return new Error(err instanceof Error ? err.message : `Connection to ${host} failed`);
}

function toAddress(entry?: { name?: string; address?: string }): ExternalAddress {
  return { name: entry?.name ?? '', address: entry?.address ?? '' };
}

/** imapflow types envelope dates as `string | Date`; normalize to a Date, falling back safely. */
function toDate(...candidates: (string | Date | undefined)[]): Date {
  for (const c of candidates) {
    if (c instanceof Date && !Number.isNaN(c.getTime())) return c;
    if (typeof c === 'string') {
      const d = new Date(c);
      if (!Number.isNaN(d.getTime())) return d;
    }
  }
  return new Date(0);
}

function parsedAddresses(input?: AddressObject | AddressObject[]): ExternalAddress[] {
  const objects = Array.isArray(input) ? input : input ? [input] : [];
  return objects.flatMap((o) => o.value.map((v) => toAddress(v)));
}

// ── Warm IMAP connection pool ─────────────────────────────────────────────────────────────────────
// A fresh IMAP dial + login costs ~1s to Gmail, and the old code paid it on EVERY list load and EVERY
// message open — so external mail felt sluggish. Instead we keep a small pool of WARM, authenticated
// connections per account and reuse them: only the first read pays the handshake; subsequent
// list/detail loads are just the fetch (~100–300ms). Idle connections are reaped after IMAP_IDLE_MS; a
// reused connection the server has since dropped is discarded and the op retried once on a fresh one.
// The `busy` flag guarantees an op never shares a connection with another op (imapflow is single-command
// per connection), so concurrent list+detail loads use separate pooled connections.

interface PooledImap {
  client: ImapFlow;
  lastUsed: number;
  usable: boolean;
  busy: boolean;
}

const IMAP_POOL = new Map<string, PooledImap[]>();
const MAX_CONNS_PER_ACCOUNT = 3;
const IMAP_IDLE_MS = 4 * 60_000;

// A mailbox layout (folder names + special-use flags) almost never changes, but resolving it costs a
// LIST round trip — previously paid on EVERY non-inbox folder view and message open. Cache it per
// account for a few minutes.
const BOX_CACHE = new Map<string, { at: number; boxes: ListResponse[] }>();
const BOX_CACHE_TTL_MS = 5 * 60_000;

async function listBoxesCached(key: string, client: ImapFlow): Promise<ListResponse[]> {
  const hit = BOX_CACHE.get(key);
  if (hit && Date.now() - hit.at <= BOX_CACHE_TTL_MS) return hit.boxes;
  const boxes = await client.list();
  BOX_CACHE.set(key, { at: Date.now(), boxes });
  return boxes;
}

/** Pool key: stable per account (an OAuth token refresh does NOT invalidate an already-open session). */
function imapPoolKey(account: ExternalMailAccount): string {
  return `${account.imap.host}:${account.imap.port}:${account.credentials.user}`;
}

function newImapClient(account: ExternalMailAccount): ImapFlow {
  const creds = account.credentials;
  return new ImapFlow({
    host: account.imap.host,
    port: account.imap.port,
    secure: account.imap.secure,
    // XOAUTH2 for OAuth-connected accounts (Gmail/Outlook sign-in), password otherwise.
    auth:
      creds.method === 'oauth'
        ? { user: creds.user, accessToken: creds.tokens.accessToken }
        : { user: creds.user, pass: creds.pass },
    logger: false,
  });
}

let imapReaper: ReturnType<typeof setInterval> | null = null;
function startImapReaper(): void {
  if (imapReaper) return;
  imapReaper = setInterval(() => {
    const now = Date.now();
    for (const [key, entries] of IMAP_POOL) {
      const keep = entries.filter((e) => {
        if (e.busy) return true; // never reap an in-flight connection
        if (e.usable && now - e.lastUsed <= IMAP_IDLE_MS) return true;
        void e.client.logout().catch(() => e.client.close());
        return false;
      });
      if (keep.length) IMAP_POOL.set(key, keep);
      else IMAP_POOL.delete(key);
    }
  }, 60_000);
  imapReaper.unref?.();
}

/** Grab a warm connection (reused), or open a new one (pooled up to the cap, else a one-shot). */
async function acquireImap(
  account: ExternalMailAccount,
): Promise<{ pooled: PooledImap | null; client: ImapFlow; reused: boolean }> {
  startImapReaper();
  const key = imapPoolKey(account);
  const entries = IMAP_POOL.get(key) ?? [];
  const idle = entries.find((e) => !e.busy && e.usable && e.client.usable);
  if (idle) {
    idle.busy = true;
    return { pooled: idle, client: idle.client, reused: true };
  }
  if (entries.length < MAX_CONNS_PER_ACCOUNT) {
    const client = newImapClient(account);
    const pooled: PooledImap = { client, lastUsed: Date.now(), usable: true, busy: true };
    client.on('close', () => {
      pooled.usable = false;
    });
    client.on('error', () => {
      pooled.usable = false;
    });
    await client.connect();
    entries.push(pooled);
    IMAP_POOL.set(key, entries);
    return { pooled, client, reused: false };
  }
  // Pool saturated (rare — a person rarely has >3 concurrent IMAP ops): a one-shot overflow connection.
  const client = newImapClient(account);
  await client.connect();
  return { pooled: null, client, reused: false };
}

/** Return a healthy connection to the pool (or close a one-shot overflow connection). */
function releaseImap(pooled: PooledImap | null, client: ImapFlow): void {
  if (pooled) {
    pooled.busy = false;
    pooled.lastUsed = Date.now();
  } else {
    void client.logout().catch(() => client.close());
  }
}

/** Drop a failed connection: remove it from the pool and close it (never reuse a broken socket). */
function discardImap(key: string, pooled: PooledImap | null, client: ImapFlow): void {
  if (pooled) {
    pooled.usable = false;
    pooled.busy = false;
    const entries = IMAP_POOL.get(key);
    if (entries) {
      const i = entries.indexOf(pooled);
      if (i >= 0) entries.splice(i, 1);
      if (entries.length === 0) IMAP_POOL.delete(key);
    }
  }
  void client.logout().catch(() => client.close());
}

/**
 * The real {@link ExternalMailConnector}: IMAP (imapflow + mailparser) for reading, SMTP (nodemailer)
 * for sending. IMAP connections are POOLED and kept warm per account (see the pool above) so only the
 * first read pays the login handshake; the rest are just the fetch. SMTP stays one-shot (sends are
 * infrequent).
 */
export class ImapSmtpConnector implements ExternalMailConnector {
  private async withImap<T>(
    account: ExternalMailAccount,
    op: (client: ImapFlow) => Promise<T>,
  ): Promise<T> {
    const key = imapPoolKey(account);
    for (let attempt = 1; attempt <= 2; attempt += 1) {
      let handle: { pooled: PooledImap | null; client: ImapFlow; reused: boolean };
      try {
        handle = await acquireImap(account);
      } catch (err: unknown) {
        throw friendlyError(err, account, account.imap.host);
      }
      try {
        const result = await op(handle.client);
        releaseImap(handle.pooled, handle.client);
        return result;
      } catch (err: unknown) {
        discardImap(key, handle.pooled, handle.client);
        // A REUSED warm connection may be a socket the server dropped while idle — retry ONCE on a
        // fresh one. A connection we just opened failing is a real error (bad creds / server down).
        if (handle.reused && attempt === 1) continue;
        throw friendlyError(err, account, account.imap.host);
      }
    }
    // Unreachable: the loop above either returns a result or throws.
    throw new Error('IMAP operation failed');
  }

  private smtpTransport(account: ExternalMailAccount) {
    const creds = account.credentials;
    return createTransport({
      host: account.smtp.host,
      port: account.smtp.port,
      secure: account.smtp.secure,
      auth:
        creds.method === 'oauth'
          ? { type: 'OAuth2', user: creds.user, accessToken: creds.tokens.accessToken }
          : { user: creds.user, pass: creds.pass },
    });
  }

  /** IMAP login + SMTP login, so a saved account is known-good for both reading and sending. */
  async verify(account: ExternalMailAccount): Promise<void> {
    await this.withImap(account, async () => undefined);
    const transport = this.smtpTransport(account);
    try {
      await transport.verify();
    } catch (err: unknown) {
      throw friendlyError(err, account, account.smtp.host);
    } finally {
      transport.close();
    }
  }

  async listFolder(
    account: ExternalMailAccount,
    opts: { folder: ExternalFolder; limit: number },
  ): Promise<ExternalMessageSummary[]> {
    return this.withImap(account, async (client) => {
      const boxes =
        opts.folder === 'inbox' ? [] : await listBoxesCached(imapPoolKey(account), client);
      const path = resolveMailboxPath(boxes, opts.folder);

      // No mailbox for this section. For `starred` fall back to the flagged messages in INBOX
      // (starring IS just \Flagged on most servers); anything else genuinely has no content.
      if (!path) {
        if (opts.folder !== 'starred') return [];
        return this.listRange(client, 'INBOX', opts.limit, { flagged: true });
      }
      return this.listRange(client, path, opts.limit);
    });
  }

  /** Newest-first envelope rows from one mailbox — the last `limit` messages, or a search subset. */
  private async listRange(
    client: ImapFlow,
    path: string,
    limit: number,
    search?: { flagged: boolean },
  ): Promise<ExternalMessageSummary[]> {
    const lock = await client.getMailboxLock(path);
    try {
      const mailbox = client.mailbox;
      const total = mailbox && typeof mailbox === 'object' ? mailbox.exists : 0;
      if (!total) return [];

      let range: string;
      if (search) {
        const uids = (await client.search(search, { uid: true })) || [];
        if (uids.length === 0) return [];
        range = uids.slice(-limit).join(',');
      } else {
        range = `${Math.max(1, total - limit + 1)}:*`;
      }

      const out: ExternalMessageSummary[] = [];
      for await (const msg of client.fetch(
        range,
        { uid: true, envelope: true, flags: true, internalDate: true },
        search ? { uid: true } : {},
      )) {
        out.push({
          uid: msg.uid,
          subject: msg.envelope?.subject || '(no subject)',
          from: toAddress(msg.envelope?.from?.[0]),
          to: (msg.envelope?.to ?? []).map((a) => toAddress(a)),
          date: toDate(msg.envelope?.date, msg.internalDate),
          seen: msg.flags?.has('\\Seen') ?? false,
        });
      }
      return out.sort((a, b) => b.date.getTime() - a.date.getTime());
    } finally {
      lock.release();
    }
  }

  async fetchMessage(
    account: ExternalMailAccount,
    folder: ExternalFolder,
    uid: number,
  ): Promise<ExternalMessage | null> {
    return this.withImap(account, async (client) => {
      // Starred falls back to INBOX (its rows come from the flagged search there).
      const boxes = folder === 'inbox' ? [] : await listBoxesCached(imapPoolKey(account), client);
      const path = resolveMailboxPath(boxes, folder) ?? (folder === 'starred' ? 'INBOX' : null);
      if (!path) return null;
      const lock = await client.getMailboxLock(path);
      try {
        const msg = await client.fetchOne(
          String(uid),
          { uid: true, source: true, envelope: true, flags: true, internalDate: true },
          { uid: true },
        );
        if (!msg || !msg.source) return null;
        const parsed = await simpleParser(msg.source);
        // Opening a message marks it seen on the server, like any other mail client would.
        await client.messageFlagsAdd(String(uid), ['\\Seen'], { uid: true }).catch(() => undefined);
        return {
          uid,
          subject: parsed.subject || msg.envelope?.subject || '(no subject)',
          from: toAddress(msg.envelope?.from?.[0] ?? parsed.from?.value[0]),
          date: toDate(parsed.date, msg.envelope?.date, msg.internalDate),
          seen: true,
          to: parsedAddresses(parsed.to),
          cc: parsedAddresses(parsed.cc),
          ...(typeof parsed.html === 'string' ? { html: parsed.html } : {}),
          ...(parsed.text ? { text: parsed.text } : {}),
        };
      } finally {
        lock.release();
      }
    });
  }

  async send(account: ExternalMailAccount, mail: OutgoingExternalMail): Promise<void> {
    const transport = this.smtpTransport(account);
    try {
      await transport.sendMail({
        from: { name: account.displayName, address: account.accountEmail },
        to: mail.to,
        ...(mail.cc?.length ? { cc: mail.cc } : {}),
        ...(mail.bcc?.length ? { bcc: mail.bcc } : {}),
        subject: mail.subject,
        ...(mail.html ? { html: mail.html } : {}),
        ...(mail.text ? { text: mail.text } : {}),
        ...(mail.attachments?.length
          ? {
              attachments: mail.attachments.map((a) => ({
                filename: a.filename,
                contentType: a.contentType,
                content: Buffer.from(a.bytes),
              })),
            }
          : {}),
      });
    } catch (err: unknown) {
      throw friendlyError(err, account, account.smtp.host);
    } finally {
      transport.close();
    }
  }
}
