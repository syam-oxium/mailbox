/**
 * Client-safe view models for external email accounts (SYS-EXT-001). Defined here — NOT imported
 * from the service index — because client components must never import a service package (its
 * adapters pull `node:fs` into the browser bundle). Server code maps service views onto these.
 */

export type ExternalMailProviderVM = 'gmail' | 'outlook' | 'yahoo' | 'icloud' | 'custom';

/** One linked account, as rendered in the sidebar, settings, and the account inbox header. */
export interface ExternalAccountVM {
  id: string;
  provider: ExternalMailProviderVM;
  providerLabel: string;
  /** `oauth` accounts reconnect via the provider's sign-in page; `password` accounts re-enter one. */
  authMethod: 'oauth' | 'password';
  accountEmail: string;
  displayName: string;
  color: string;
  status: 'connected' | 'error';
  error?: string;
}

/**
 * The standard sections shown under each connected account, mirroring the primary mailbox nav.
 * MIRRORS the service's `EXTERNAL_FOLDERS` (domain/external-account.ts) — kept as a client-safe
 * copy because client components must not import the service package.
 */
export type ExternalFolderKey =
  'inbox' | 'starred' | 'sent' | 'drafts' | 'spam' | 'trash' | 'archive';

export const EXTERNAL_FOLDER_NAV: { key: ExternalFolderKey; label: string }[] = [
  { key: 'inbox', label: 'Inbox' },
  { key: 'starred', label: 'Starred' },
  { key: 'sent', label: 'Sent' },
  { key: 'drafts', label: 'Drafts' },
  { key: 'spam', label: 'Spam' },
  { key: 'trash', label: 'Trash' },
  { key: 'archive', label: 'Archive' },
];

/** Provider choice metadata for the manual (password) "Add account" form. */
export interface ExternalProviderOptionVM {
  provider: ExternalMailProviderVM;
  label: string;
  /** Guidance shown next to the password field (app passwords etc.). */
  passwordHint?: string;
  /** True when the user must supply IMAP/SMTP servers themselves. */
  needsServers: boolean;
}

/** A "sign in with…" provider button (Gmail/Outlook) and whether this deployment configured it. */
export interface ExternalOAuthProviderVM {
  provider: ExternalMailProviderVM;
  label: string;
  configured: boolean;
}
