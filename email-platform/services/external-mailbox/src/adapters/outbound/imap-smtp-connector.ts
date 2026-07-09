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

/**
 * The real {@link ExternalMailConnector}: IMAP (imapflow + mailparser) for reading, SMTP
 * (nodemailer) for sending. Connections are short-lived — dial, do one operation, log out — which
 * keeps this stateless across requests at the cost of a handshake per call; fine at "a person reads
 * their inbox" rates.
 */
export class ImapSmtpConnector implements ExternalMailConnector {
  private async withImap<T>(
    account: ExternalMailAccount,
    op: (client: ImapFlow) => Promise<T>,
  ): Promise<T> {
    const creds = account.credentials;
    const client = new ImapFlow({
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
    try {
      await client.connect();
      return await op(client);
    } catch (err: unknown) {
      throw friendlyError(err, account, account.imap.host);
    } finally {
      await client.logout().catch(() => client.close());
    }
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
      const boxes = opts.folder === 'inbox' ? [] : await client.list();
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
      const boxes = folder === 'inbox' ? [] : await client.list();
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
        text: mail.text,
      });
    } catch (err: unknown) {
      throw friendlyError(err, account, account.smtp.host);
    } finally {
      transport.close();
    }
  }
}
