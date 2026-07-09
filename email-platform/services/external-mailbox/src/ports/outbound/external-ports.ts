import type {
  ExternalMailAccount,
  ExternalMessage,
  ExternalMessageSummary,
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
  /** Newest-first envelope listing of the account's INBOX. */
  listInbox(account: ExternalMailAccount, opts: { limit: number }): Promise<ExternalMessageSummary[]>;
  /** Fetch + parse one message by UID (marking it seen), or null when it no longer exists. */
  fetchMessage(account: ExternalMailAccount, uid: number): Promise<ExternalMessage | null>;
  /** Send a message through the account's SMTP server, from the account's own address. */
  send(account: ExternalMailAccount, mail: OutgoingExternalMail): Promise<void>;
}

export interface Clock {
  now(): Date;
}

export interface IdGenerator {
  next(prefix?: string): string;
}
