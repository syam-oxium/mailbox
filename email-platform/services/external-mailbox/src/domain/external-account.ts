/**
 * SYS-EXT-001 — external email accounts (use the mailbox as a full email client).
 *
 * A user links another email address they own (Gmail, Outlook, Yahoo, iCloud, or any custom
 * IMAP/SMTP server) with an app password; we persist an {@link ExternalMailAccount} and read/send
 * mail on it live over IMAP/SMTP. Protocol specifics live behind {@link ExternalMailConnector}
 * adapters, so the application layer never touches a mail library.
 */

/** Known provider presets plus a fully manual `custom` server setup. */
export type ExternalMailProvider = 'gmail' | 'outlook' | 'yahoo' | 'icloud' | 'custom';

/** Health of an account: linked and working vs. its last operation failed (e.g. password revoked). */
export type ExternalAccountStatus = 'connected' | 'error';

/** One mail server endpoint. `secure` = implicit TLS from byte one (ports 993/465); STARTTLS ports (587/143) set it false. */
export interface MailServerSettings {
  host: string;
  port: number;
  secure: boolean;
}

/** OAuth material for a connected account. Held server-side only — never sent to the browser. */
export interface OAuthTokens {
  accessToken: string;
  refreshToken?: string;
  /** Epoch ms at which `accessToken` expires, when the provider tells us. */
  expiresAt?: number;
  scope?: string;
}

/**
 * IMAP/SMTP login material. Held server-side only — never sent to the browser.
 * Password accounts log in with an app password; OAuth accounts (Gmail/Outlook "sign in with…")
 * log in with XOAUTH2 using tokens granted on the provider's own consent screen.
 */
export type MailCredentials =
  | { method: 'password'; user: string; pass: string }
  | { method: 'oauth'; user: string; tokens: OAuthTokens };

/**
 * A linked external email account. `id` is ours; `ownerEmail` is the webmail user who linked it;
 * `accountEmail` is the external address. `credentials` are sensitive and stripped (via
 * {@link toAccountView}) before the record crosses to the client.
 */
export interface ExternalMailAccount {
  id: string;
  ownerEmail: string;
  provider: ExternalMailProvider;
  accountEmail: string;
  displayName: string;
  color: string;
  status: ExternalAccountStatus;
  createdAt: Date;
  imap: MailServerSettings;
  smtp: MailServerSettings;
  credentials: MailCredentials;
  /** Last error message when `status === 'error'`. */
  error?: string;
}

/** Client-safe projection of an account — everything except server settings and credentials. */
export interface ExternalAccountView {
  id: string;
  provider: ExternalMailProvider;
  providerLabel: string;
  /** How the account signs in — lets the UI offer "Reconnect" (oauth) vs. re-enter password. */
  authMethod: MailAuthMethod;
  accountEmail: string;
  displayName: string;
  color: string;
  status: ExternalAccountStatus;
  error?: string;
}

/** Strip credentials/servers so an account record can safely cross to the client. */
export function toAccountView(account: ExternalMailAccount): ExternalAccountView {
  return {
    id: account.id,
    provider: account.provider,
    providerLabel: providerLabel(account.provider),
    authMethod: account.credentials.method,
    accountEmail: account.accountEmail,
    displayName: account.displayName,
    color: account.color,
    status: account.status,
    ...(account.error !== undefined ? { error: account.error } : {}),
  };
}

/** Colours cycled through as accounts are added, so each account is visually distinct in the UI. */
export const ACCOUNT_COLORS = ['highlight', 'success', 'warning', 'destructive'] as const;

/** How a provider's accounts sign in: a redirect to the provider's own login (OAuth) or a password form. */
export type MailAuthMethod = 'oauth' | 'password';

/** Preset server settings for the providers we know; `custom` supplies its own. */
export interface ProviderPreset {
  provider: ExternalMailProvider;
  label: string;
  /** `oauth` presets connect via the provider's sign-in page; `password` presets use the form. */
  authMethod: MailAuthMethod;
  imap?: MailServerSettings;
  smtp?: MailServerSettings;
  /** Shown next to the password field — most big providers need an app password, not the real one. */
  passwordHint?: string;
}

export const PROVIDER_PRESETS: Record<ExternalMailProvider, ProviderPreset> = {
  gmail: {
    provider: 'gmail',
    label: 'Gmail',
    authMethod: 'oauth',
    imap: { host: 'imap.gmail.com', port: 993, secure: true },
    smtp: { host: 'smtp.gmail.com', port: 465, secure: true },
  },
  outlook: {
    provider: 'outlook',
    label: 'Outlook / Hotmail',
    authMethod: 'oauth',
    imap: { host: 'outlook.office365.com', port: 993, secure: true },
    smtp: { host: 'smtp.office365.com', port: 587, secure: false },
  },
  yahoo: {
    provider: 'yahoo',
    label: 'Yahoo Mail',
    authMethod: 'password',
    imap: { host: 'imap.mail.yahoo.com', port: 993, secure: true },
    smtp: { host: 'smtp.mail.yahoo.com', port: 465, secure: true },
    passwordHint: 'Generate an app password under Yahoo Account Security.',
  },
  icloud: {
    provider: 'icloud',
    label: 'iCloud Mail',
    authMethod: 'password',
    imap: { host: 'imap.mail.me.com', port: 993, secure: true },
    smtp: { host: 'smtp.mail.me.com', port: 587, secure: false },
    passwordHint: 'Create an app-specific password at appleid.apple.com.',
  },
  custom: {
    provider: 'custom',
    label: 'Other (IMAP/SMTP)',
    authMethod: 'password',
    passwordHint: 'Your mailbox password, or an app password if your provider requires one.',
  },
};

/** Human label for a provider, e.g. for buttons and account names. */
export function providerLabel(provider: ExternalMailProvider): string {
  return PROVIDER_PRESETS[provider].label;
}

/**
 * The standard mail sections offered for every linked account, mirroring the primary mailbox nav.
 * Each maps to a real IMAP mailbox on the provider via RFC 6154 SPECIAL-USE flags (Gmail/Outlook/
 * Yahoo/iCloud all advertise them), with name heuristics as fallback; `starred` falls back to a
 * flagged-message search in INBOX when the server has no \Flagged mailbox.
 */
export type ExternalFolder = 'inbox' | 'starred' | 'sent' | 'drafts' | 'spam' | 'trash' | 'archive';

export const EXTERNAL_FOLDERS: { key: ExternalFolder; label: string }[] = [
  { key: 'inbox', label: 'Inbox' },
  { key: 'starred', label: 'Starred' },
  { key: 'sent', label: 'Sent' },
  { key: 'drafts', label: 'Drafts' },
  { key: 'spam', label: 'Spam' },
  { key: 'trash', label: 'Trash' },
  { key: 'archive', label: 'Archive' },
];

export function isExternalFolder(value: string): value is ExternalFolder {
  return EXTERNAL_FOLDERS.some((f) => f.key === value);
}

/** A parsed mailbox address as shown in list rows and headers. */
export interface ExternalAddress {
  name: string;
  address: string;
}

/** One row of an external folder listing — envelope data only (bodies are fetched on open). */
export interface ExternalMessageSummary {
  /** IMAP UID — stable within its mailbox (pass the same folder back to fetch the message). */
  uid: number;
  subject: string;
  from: ExternalAddress;
  /** Envelope recipients — lets Sent/Drafts rows show "To …" instead of the user's own name. */
  to?: ExternalAddress[];
  date: Date;
  seen: boolean;
}

/** A full external message, fetched and parsed on open. `html` is UNTRUSTED — sanitize before render. */
export interface ExternalMessage extends ExternalMessageSummary {
  to: ExternalAddress[];
  cc: ExternalAddress[];
  html?: string;
  text?: string;
}

/** A file attached to an outgoing external message (bytes travel straight to SMTP, never stored). */
export interface OutgoingAttachment {
  filename: string;
  contentType: string;
  bytes: Uint8Array;
}

/** An outgoing message sent from a linked account over its SMTP server. Needs `html` or `text`. */
export interface OutgoingExternalMail {
  to: string[];
  cc?: string[];
  bcc?: string[];
  subject: string;
  /** Rich body from the shared composer; sanitized by the caller before it gets here. */
  html?: string;
  /** Plain-text body (or the plain-text alternative when `html` is set). */
  text?: string;
  attachments?: OutgoingAttachment[];
}
