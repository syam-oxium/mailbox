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
} from '../ports/outbound/external-ports';
import {
  ACCOUNT_COLORS,
  PROVIDER_PRESETS,
  providerLabel,
  toAccountView,
  type ExternalAccountView,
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
  ids: IdGenerator;
  clock: Clock;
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

function resolveServers(input: AddAccountInput): { imap: MailServerSettings; smtp: MailServerSettings } {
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

  /** The provider presets, for rendering the "Add account" form (labels, hints, custom-or-not). */
  providers(): ProviderPreset[] {
    return Object.values(PROVIDER_PRESETS);
  }

  /**
   * Link a new account: validate, prove the credentials work against the real servers, then persist.
   * Nothing is stored when verification fails, so the list never contains dead accounts.
   */
  async addAccount(input: AddAccountInput): Promise<ExternalAccountView> {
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
      credentials: { user: input.username?.trim() || accountEmail, pass: input.password },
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
  }

  /**
   * Newest-first INBOX listing for an owned account. A failing pull marks the account `error`
   * (persisted, shown in the UI) and rethrows; a successful pull clears a previous error.
   */
  async listInbox(input: {
    ownerEmail: string;
    id: string;
    limit?: number;
  }): Promise<ExternalMessageSummary[]> {
    const account = await this.owned(input);
    return this.withStatusTracking(account, () =>
      this.deps.connector.listInbox(account, { limit: input.limit ?? 30 }),
    );
  }

  /** Fetch one full message (marking it seen). Returns null when it no longer exists on the server. */
  async readMessage(input: {
    ownerEmail: string;
    id: string;
    uid: number;
  }): Promise<ExternalMessage | null> {
    const account = await this.owned(input);
    return this.withStatusTracking(account, () =>
      this.deps.connector.fetchMessage(account, input.uid),
    );
  }

  /** Send from an owned account through its SMTP server. Recipients are validated first. */
  async sendFromAccount(input: {
    ownerEmail: string;
    id: string;
    mail: OutgoingExternalMail;
  }): Promise<void> {
    const account = await this.owned(input);
    const { mail } = input;
    if (mail.to.length === 0) throw new ValidationError('At least one recipient is required');
    const validated: OutgoingExternalMail = {
      ...mail,
      to: mail.to.map((r) => parseAddress(r, 'To')),
      cc: mail.cc?.map((r) => parseAddress(r, 'Cc')),
      bcc: mail.bcc?.map((r) => parseAddress(r, 'Bcc')),
      subject: mail.subject.trim(),
    };
    await this.withStatusTracking(account, () => this.deps.connector.send(account, validated));
  }

  private async owned(input: { ownerEmail: string; id: string }): Promise<ExternalMailAccount> {
    const account = await this.deps.repo.get(input.id);
    if (!account) throw new NotFoundError(`account ${input.id} not found`);
    if (account.ownerEmail !== input.ownerEmail) {
      throw new PermissionDeniedError('cannot use another user’s account');
    }
    return account;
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
