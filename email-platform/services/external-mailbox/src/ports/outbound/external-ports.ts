import type {
  ExternalFolder,
  ExternalMailAccount,
  ExternalMailProvider,
  ExternalMessage,
  ExternalMessageSummary,
  OAuthTokens,
  OutgoingExternalMail,
} from '../../domain/external-account';

/** Persistence for {@link ExternalMailAccount} records (one file/table across all users). */
export interface ExternalAccountRepo {
  put(account: ExternalMailAccount): Promise<void>;
  get(id: string): Promise<ExternalMailAccount | null>;
  listByOwner(ownerEmail: string): Promise<ExternalMailAccount[]>;
  remove(id: string): Promise<void>;
}

/**
 * The protocol adapter for one linked account: log in over IMAP/SMTP with the account's stored
 * settings and read/send mail. Implementations must throw an `Error` whose message is safe and
 * useful to show the user (auth failed, host unreachable, …).
 */
export interface ExternalMailConnector {
  /** Prove the settings work (IMAP login + SMTP login) before an account is saved. */
  verify(account: ExternalMailAccount): Promise<void>;
  /** Newest-first envelope listing of one standard folder (missing folder on the server → empty). */
  listFolder(
    account: ExternalMailAccount,
    opts: { folder: ExternalFolder; limit: number },
  ): Promise<ExternalMessageSummary[]>;
  /** Fetch + parse one message by folder+UID (marking it seen), or null when it no longer exists. */
  fetchMessage(
    account: ExternalMailAccount,
    folder: ExternalFolder,
    uid: number,
  ): Promise<ExternalMessage | null>;
  /** Send a message through the account's SMTP server, from the account's own address. */
  send(account: ExternalMailAccount, mail: OutgoingExternalMail): Promise<void>;
}

/**
 * A provider-specific OAuth adapter for the "sign in with Google/Microsoft" connect flow — the user
 * is redirected to the provider's own login/consent page and never types a password here.
 * `isConfigured()` gates the whole flow on the deployment having supplied client credentials, so the
 * UI can show a clear "set up credentials" state instead of dead buttons. Adapters throw
 * {@link ConnectorNotConfiguredError} if called while unconfigured.
 */
export interface MailOAuthConnector {
  readonly provider: ExternalMailProvider;
  /** True when this deployment has the client id/secret this provider needs. */
  isConfigured(): boolean;
  /** The provider's OAuth consent URL to redirect the user to. */
  authorizeUrl(input: { state: string; redirectUri: string }): string;
  /** Exchange an authorization `code` for tokens plus the connected account's email address. */
  exchangeCode(input: {
    code: string;
    redirectUri: string;
  }): Promise<{ tokens: OAuthTokens; accountEmail: string }>;
  /** Trade the refresh token for a fresh access token (access tokens last ~1 hour). */
  refresh(tokens: OAuthTokens): Promise<OAuthTokens>;
}

/** Thrown when a connector method is invoked but the deployment hasn't configured its credentials. */
export class ConnectorNotConfiguredError extends Error {
  constructor(readonly provider: ExternalMailProvider) {
    super(`${provider} mail connector is not configured`);
    this.name = 'ConnectorNotConfiguredError';
  }
}

export interface Clock {
  now(): Date;
}

export interface IdGenerator {
  next(prefix?: string): string;
}
