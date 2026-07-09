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

/** IMAP/SMTP login material. Held server-side only — never sent to the browser. */
export interface MailCredentials {
  user: string;
  pass: string;
}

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
    accountEmail: account.accountEmail,
    displayName: account.displayName,
    color: account.color,
    status: account.status,
    ...(account.error !== undefined ? { error: account.error } : {}),
  };
}

/** Colours cycled through as accounts are added, so each account is visually distinct in the UI. */
export const ACCOUNT_COLORS = ['highlight', 'success', 'warning', 'destructive'] as const;

/** Preset server settings for the providers we know; `custom` supplies its own. */
export interface ProviderPreset {
  provider: ExternalMailProvider;
  label: string;
  imap?: MailServerSettings;
  smtp?: MailServerSettings;
  /** Shown next to the password field — most big providers need an app password, not the real one. */
  passwordHint?: string;
}

export const PROVIDER_PRESETS: Record<ExternalMailProvider, ProviderPreset> = {
  gmail: {
    provider: 'gmail',
    label: 'Gmail',
    imap: { host: 'imap.gmail.com', port: 993, secure: true },
    smtp: { host: 'smtp.gmail.com', port: 465, secure: true },
    passwordHint:
      'Use a Google App Password (Google Account → Security → 2-Step Verification → App passwords).',
  },
  outlook: {
    provider: 'outlook',
    label: 'Outlook / Hotmail',
    imap: { host: 'outlook.office365.com', port: 993, secure: true },
    smtp: { host: 'smtp.office365.com', port: 587, secure: false },
    passwordHint: 'Use an app password from your Microsoft account security settings.',
  },
  yahoo: {
    provider: 'yahoo',
    label: 'Yahoo Mail',
    imap: { host: 'imap.mail.yahoo.com', port: 993, secure: true },
    smtp: { host: 'smtp.mail.yahoo.com', port: 465, secure: true },
    passwordHint: 'Generate an app password under Yahoo Account Security.',
  },
  icloud: {
    provider: 'icloud',
    label: 'iCloud Mail',
    imap: { host: 'imap.mail.me.com', port: 993, secure: true },
    smtp: { host: 'smtp.mail.me.com', port: 587, secure: false },
    passwordHint: 'Create an app-specific password at appleid.apple.com.',
  },
  custom: {
    provider: 'custom',
    label: 'Other (IMAP/SMTP)',
    passwordHint: 'Your mailbox password, or an app password if your provider requires one.',
  },
};

/** Human label for a provider, e.g. for buttons and account names. */
export function providerLabel(provider: ExternalMailProvider): string {
  return PROVIDER_PRESETS[provider].label;
}

/** A parsed mailbox address as shown in list rows and headers. */
export interface ExternalAddress {
  name: string;
  address: string;
}

/** One row of an external inbox listing — envelope data only (bodies are fetched on open). */
export interface ExternalMessageSummary {
  /** IMAP UID — stable within the mailbox, used to fetch the full message. */
  uid: number;
  subject: string;
  from: ExternalAddress;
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

/** An outgoing message sent from a linked account over its SMTP server. */
export interface OutgoingExternalMail {
  to: string[];
  cc?: string[];
  bcc?: string[];
  subject: string;
  text: string;
}
