import {
  EmailAddress,
  NotFoundError,
  PermissionDeniedError,
  ValidationError,
} from '@email-platform/domain-core';
import type {
  Clock,
  ExternalAccountRepo,
  ExternalMailConnector,
  IdGenerator,
  MailOAuthConnector,
} from '../ports/outbound/external-ports';
import {
  ACCOUNT_COLORS,
  PROVIDER_PRESETS,
  providerLabel,
  toAccountView,
  type ExternalAccountView,
  type ExternalFolder,
  type ExternalMailAccount,
  type ExternalMailProvider,
  type ExternalMessage,
  type ExternalMessageSummary,
  type MailServerSettings,
  type OutgoingExternalMail,
  type ProviderPreset,
} from '../domain/external-account';

export interface ExternalMailboxDeps {
  repo: ExternalAccountRepo;
  connector: ExternalMailConnector;
  /** OAuth adapters for "sign in with…" providers (Gmail/Outlook). */
  oauth: MailOAuthConnector[];
  ids: IdGenerator;
  clock: Clock;
}

/** Whether an OAuth provider is available and set up, for rendering the connect buttons. */
export interface OAuthProviderStatus {
  provider: ExternalMailProvider;
  label: string;
  configured: boolean;
}

/** Refresh an OAuth access token this long before its stated expiry, to absorb clock skew. */
const TOKEN_REFRESH_MARGIN_MS = 2 * 60 * 1000;

// ── Read cache (stale-while-revalidate) ──────────────────────────────────────────────────────────
// Even on a warm pooled connection, every folder view costs an IMAP round trip to the provider and
// every message open a full body download+parse — paid BEFORE any HTML can render, on every click.
// So reads are cached here: a folder listing younger than LIST_FRESH_MS is served as-is; older (but
// not ancient) is served INSTANTLY while a background refresh updates it for the next render; only a
// cold cache blocks on the provider. Message bodies are immutable, so they cache hard (LRU-capped).

/** Serve a cached folder listing without any refresh when younger than this. */
const LIST_FRESH_MS = 20_000;
/** Serve a stale listing (while refreshing in the background) up to this age; older blocks. */
const LIST_STALE_MAX_MS = 15 * 60_000;
/** Message bodies never change; cap the cache by entries rather than age. */
const MESSAGE_TTL_MS = 30 * 60_000;
/** A missing message (deleted/expired uid) is cached briefly so stale links don't hammer IMAP. */
const MESSAGE_NULL_TTL_MS = 30_000;
const MESSAGE_CACHE_MAX = 100;

interface ListCacheEntry {
  at: number;
  rows: ExternalMessageSummary[];
}

interface MessageCacheEntry {
  at: number;
  message: ExternalMessage | null;
}

export interface AddAccountInput {
  ownerEmail: string;
  provider: ExternalMailProvider;
  accountEmail: string;
  password: string;
  /** Shown as the account's name in the UI and as the From display name. Defaults to the address. */
  displayName?: string;
  /** Login user when it differs from the address (rare). Defaults to `accountEmail`. */
  username?: string;
  /** Required for `custom`; ignored for preset providers. */
  imap?: MailServerSettings;
  smtp?: MailServerSettings;
}

function parseAddress(input: string, field: string): string {
  const parsed = EmailAddress.parse(input);
  if (!parsed.ok) throw new ValidationError(`${field}: ${parsed.error.message}`);
  return parsed.value.toString();
}

function resolveServers(input: AddAccountInput): {
  imap: MailServerSettings;
  smtp: MailServerSettings;
} {
  const preset: ProviderPreset = PROVIDER_PRESETS[input.provider];
  const imap = preset.imap ?? input.imap;
  const smtp = preset.smtp ?? input.smtp;
  if (!imap?.host || !smtp?.host) {
    throw new ValidationError('IMAP and SMTP server settings are required for a custom account');
  }
  return { imap, smtp };
}

/**
 * SYS-EXT-001 — manage a user's linked external email accounts and read/send their mail live over
 * IMAP/SMTP. Protocol specifics live in the {@link ExternalMailConnector} adapter; this service only
 * orchestrates: verify-then-save, list, remove, inbox listing, message read, and send — with
 * ownership enforced on every per-account operation.
 */
export class ExternalMailboxService {
  constructor(private readonly deps: ExternalMailboxDeps) {}

  /** Folder listings by `<accountId>:<folder>` (see the stale-while-revalidate constants above). */
  private listCache = new Map<string, ListCacheEntry>();
  /** Keys with a background refresh already in flight, so stale hits don't stampede the provider. */
  private listRefreshing = new Set<string>();
  /** Immutable message bodies by `<accountId>:<folder>:<uid>`, LRU-evicted at MESSAGE_CACHE_MAX. */
  private messageCache = new Map<string, MessageCacheEntry>();

  /** The provider presets, for rendering the "Add account" form (labels, hints, custom-or-not). */
  providers(): ProviderPreset[] {
    return Object.values(PROVIDER_PRESETS);
  }

  /** The "sign in with…" providers and whether each has client credentials configured. */
  oauthProviders(): OAuthProviderStatus[] {
    return this.deps.oauth.map((c) => ({
      provider: c.provider,
      label: providerLabel(c.provider),
      configured: c.isConfigured(),
    }));
  }

  isOAuthConfigured(provider: ExternalMailProvider): boolean {
    return this.oauthConnector(provider).isConfigured();
  }

  /** Begin an OAuth connect — the provider consent URL to redirect to. Throws if unconfigured. */
  beginConnect(input: {
    provider: ExternalMailProvider;
    state: string;
    redirectUri: string;
  }): string {
    return this.oauthConnector(input.provider).authorizeUrl({
      state: input.state,
      redirectUri: input.redirectUri,
    });
  }

  /**
   * Finish an OAuth connect: exchange the code for tokens, prove IMAP/SMTP access actually works
   * (a tenant can have IMAP disabled even after consent), then persist. Reconnecting an address
   * that's already linked updates its tokens in place instead of duplicating the account.
   */
  async completeConnect(input: {
    ownerEmail: string;
    provider: ExternalMailProvider;
    code: string;
    redirectUri: string;
  }): Promise<ExternalAccountView> {
    const connector = this.oauthConnector(input.provider);
    const { tokens, accountEmail } = await connector.exchangeCode({
      code: input.code,
      redirectUri: input.redirectUri,
    });
    if (!accountEmail) throw new Error('The provider did not return the account email');

    const preset = PROVIDER_PRESETS[input.provider];
    if (!preset.imap || !preset.smtp) {
      throw new ValidationError(`${providerLabel(input.provider)} has no preset mail servers`);
    }

    const existing = await this.deps.repo.listByOwner(input.ownerEmail);
    const previous = existing.find(
      (a) => a.accountEmail.toLowerCase() === accountEmail.toLowerCase(),
    );
    const account: ExternalMailAccount = previous
      ? {
          ...previous,
          status: 'connected',
          error: undefined,
          credentials: { method: 'oauth', user: accountEmail, tokens },
        }
      : {
          id: this.deps.ids.next('extacct'),
          ownerEmail: input.ownerEmail,
          provider: input.provider,
          accountEmail,
          displayName: `${providerLabel(input.provider)} · ${accountEmail}`,
          color: ACCOUNT_COLORS[existing.length % ACCOUNT_COLORS.length]!,
          status: 'connected',
          createdAt: this.deps.clock.now(),
          imap: preset.imap,
          smtp: preset.smtp,
          credentials: { method: 'oauth', user: accountEmail, tokens },
        };

    await this.deps.connector.verify(account);
    await this.deps.repo.put(account);
    return toAccountView(account);
  }

  /**
   * Link a new password-based account: validate, prove the credentials work against the real
   * servers, then persist. Nothing is stored when verification fails, so the list never contains
   * dead accounts. OAuth providers (Gmail/Outlook) must use the sign-in flow instead.
   */
  async addAccount(input: AddAccountInput): Promise<ExternalAccountView> {
    if (PROVIDER_PRESETS[input.provider].authMethod === 'oauth') {
      throw new ValidationError(
        `Connect ${providerLabel(input.provider)} with its sign-in button — no password needed`,
      );
    }
    const accountEmail = parseAddress(input.accountEmail, 'Account email');
    if (!input.password) throw new ValidationError('Password is required');
    const { imap, smtp } = resolveServers(input);

    const existing = await this.deps.repo.listByOwner(input.ownerEmail);
    if (existing.some((a) => a.accountEmail.toLowerCase() === accountEmail.toLowerCase())) {
      throw new ValidationError(`${accountEmail} is already connected`);
    }

    const account: ExternalMailAccount = {
      id: this.deps.ids.next('extacct'),
      ownerEmail: input.ownerEmail,
      provider: input.provider,
      accountEmail,
      displayName: input.displayName?.trim() || accountEmail,
      color: ACCOUNT_COLORS[existing.length % ACCOUNT_COLORS.length]!,
      status: 'connected',
      createdAt: this.deps.clock.now(),
      imap,
      smtp,
      credentials: {
        method: 'password',
        user: input.username?.trim() || accountEmail,
        pass: input.password,
      },
    };

    await this.deps.connector.verify(account);
    await this.deps.repo.put(account);
    return toAccountView(account);
  }

  /** The caller's linked accounts (client-safe views), oldest first — stable sidebar order. */
  async listAccounts(ownerEmail: string): Promise<ExternalAccountView[]> {
    const accounts = await this.deps.repo.listByOwner(ownerEmail);
    return accounts
      .sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime())
      .map(toAccountView);
  }

  /** One owned account as a client-safe view. Throws if missing or owned by someone else. */
  async getAccount(input: { ownerEmail: string; id: string }): Promise<ExternalAccountView> {
    return toAccountView(await this.owned(input));
  }

  /** Unlink an account the caller owns. Throws if it doesn't exist or belongs to someone else. */
  async removeAccount(input: { ownerEmail: string; id: string }): Promise<void> {
    const account = await this.owned(input);
    await this.deps.repo.remove(account.id);
    // Drop everything cached for the account — its credentials are gone with it.
    for (const key of this.listCache.keys()) {
      if (key.startsWith(`${account.id}:`)) this.listCache.delete(key);
    }
    for (const key of this.messageCache.keys()) {
      if (key.startsWith(`${account.id}:`)) this.messageCache.delete(key);
    }
  }

  /**
   * Newest-first listing of one folder, served from the read cache when possible: a fresh entry
   * returns instantly; a stale-but-recent one ALSO returns instantly while a background refresh
   * updates it for the next render; only a cold cache waits on the provider. A failing pull marks
   * the account `error` (persisted, shown in the UI) and rethrows; a successful pull clears it.
   */
  async listFolder(input: {
    ownerEmail: string;
    id: string;
    folder?: ExternalFolder;
    limit?: number;
  }): Promise<ExternalMessageSummary[]> {
    const account = await this.ownedFresh(input);
    const folder = input.folder ?? 'inbox';
    const limit = input.limit ?? 30;
    const key = `${account.id}:${folder}`;

    const cached = this.listCache.get(key);
    const age = cached ? this.deps.clock.now().getTime() - cached.at : Number.POSITIVE_INFINITY;
    if (cached && age <= LIST_FRESH_MS) return cached.rows;
    if (cached && age <= LIST_STALE_MAX_MS) {
      this.refreshListInBackground(account, folder, limit, key);
      return cached.rows;
    }

    const rows = await this.withStatusTracking(account, () =>
      this.deps.connector.listFolder(account, { folder, limit }),
    );
    this.listCache.set(key, { at: this.deps.clock.now().getTime(), rows });
    return rows;
  }

  /** Refresh one cached listing off the request path. Failures keep the stale entry (and mark the
   *  account error via status tracking) rather than surfacing on a render that already succeeded. */
  private refreshListInBackground(
    account: ExternalMailAccount,
    folder: ExternalFolder,
    limit: number,
    key: string,
  ): void {
    if (this.listRefreshing.has(key)) return;
    this.listRefreshing.add(key);
    void this.withStatusTracking(account, () =>
      this.deps.connector.listFolder(account, { folder, limit }),
    )
      .then((rows) => {
        this.listCache.set(key, { at: this.deps.clock.now().getTime(), rows });
      })
      .catch(() => undefined)
      .finally(() => {
        this.listRefreshing.delete(key);
      });
  }

  /**
   * Fetch one full message (marking it seen). Bodies are immutable, so a cache hit skips the
   * provider entirely — reopening a message is instant. Returns null when it no longer exists.
   */
  async readMessage(input: {
    ownerEmail: string;
    id: string;
    folder?: ExternalFolder;
    uid: number;
  }): Promise<ExternalMessage | null> {
    const account = await this.ownedFresh(input);
    const folder = input.folder ?? 'inbox';
    const key = `${account.id}:${folder}:${input.uid}`;

    const hit = this.messageCache.get(key);
    if (hit) {
      const ttl = hit.message ? MESSAGE_TTL_MS : MESSAGE_NULL_TTL_MS;
      if (this.deps.clock.now().getTime() - hit.at <= ttl) return hit.message;
    }

    const message = await this.withStatusTracking(account, () =>
      this.deps.connector.fetchMessage(account, folder, input.uid),
    );
    this.messageCache.delete(key); // re-insert = move to the back of the LRU order
    this.messageCache.set(key, { at: this.deps.clock.now().getTime(), message });
    while (this.messageCache.size > MESSAGE_CACHE_MAX) {
      const oldest = this.messageCache.keys().next().value;
      if (oldest === undefined) break;
      this.messageCache.delete(oldest);
    }
    if (message) {
      // The open marked it seen on the server — patch any cached listing so rows agree instantly.
      const listKey = `${account.id}:${folder}`;
      const listed = this.listCache.get(listKey);
      if (listed) {
        this.listCache.set(listKey, {
          ...listed,
          rows: listed.rows.map((r) => (r.uid === input.uid ? { ...r, seen: true } : r)),
        });
      }
    }
    return message;
  }

  /** Send from an owned account through its SMTP server. Recipients are validated first. */
  async sendFromAccount(input: {
    ownerEmail: string;
    id: string;
    mail: OutgoingExternalMail;
  }): Promise<void> {
    const account = await this.ownedFresh(input);
    const { mail } = input;
    if (mail.to.length === 0) throw new ValidationError('At least one recipient is required');
    if (!mail.html?.trim() && !mail.text?.trim()) {
      throw new ValidationError('Write a message body');
    }
    const validated: OutgoingExternalMail = {
      ...mail,
      to: mail.to.map((r) => parseAddress(r, 'To')),
      cc: mail.cc?.map((r) => parseAddress(r, 'Cc')),
      bcc: mail.bcc?.map((r) => parseAddress(r, 'Bcc')),
      subject: mail.subject.trim(),
    };
    await this.withStatusTracking(account, () => this.deps.connector.send(account, validated));
    // The provider's Sent folder just gained a message — drop its cached listing so it shows next visit.
    this.listCache.delete(`${account.id}:sent`);
  }

  private oauthConnector(provider: ExternalMailProvider): MailOAuthConnector {
    const connector = this.deps.oauth.find((c) => c.provider === provider);
    if (!connector) throw new NotFoundError(`no sign-in connector for provider ${provider}`);
    return connector;
  }

  private async owned(input: { ownerEmail: string; id: string }): Promise<ExternalMailAccount> {
    const account = await this.deps.repo.get(input.id);
    if (!account) throw new NotFoundError(`account ${input.id} not found`);
    if (account.ownerEmail !== input.ownerEmail) {
      throw new PermissionDeniedError('cannot use another user’s account');
    }
    return account;
  }

  /**
   * An owned account with usable credentials: OAuth access tokens expire hourly, so when one is at
   * (or near) expiry, trade the refresh token for a fresh one and persist it before the protocol
   * connector dials in. Password accounts pass through untouched.
   */
  private async ownedFresh(input: {
    ownerEmail: string;
    id: string;
  }): Promise<ExternalMailAccount> {
    const account = await this.owned(input);
    const creds = account.credentials;
    if (creds.method !== 'oauth') return account;
    const expiresAt = creds.tokens.expiresAt;
    const stale =
      expiresAt !== undefined &&
      expiresAt - TOKEN_REFRESH_MARGIN_MS <= this.deps.clock.now().getTime();
    if (!stale) return account;
    try {
      const tokens = await this.oauthConnector(account.provider).refresh(creds.tokens);
      const refreshed: ExternalMailAccount = {
        ...account,
        credentials: { ...creds, tokens },
      };
      await this.deps.repo.put(refreshed);
      return refreshed;
    } catch {
      // A dead refresh token means the grant was revoked — surface a reconnect-shaped error.
      const message = 'Sign-in expired — reconnect this account from Settings.';
      await this.deps.repo.put({ ...account, status: 'error', error: message });
      throw new Error(message);
    }
  }

  /** Run one connector operation, persisting `error` on failure and clearing it on recovery. */
  private async withStatusTracking<T>(
    account: ExternalMailAccount,
    op: () => Promise<T>,
  ): Promise<T> {
    try {
      const result = await op();
      if (account.status === 'error') {
        await this.deps.repo.put({ ...account, status: 'connected', error: undefined });
      }
      return result;
    } catch (err: unknown) {
      const message =
        err instanceof Error ? err.message : `${providerLabel(account.provider)} request failed`;
      await this.deps.repo.put({ ...account, status: 'error', error: message });
      throw err;
    }
  }
}
