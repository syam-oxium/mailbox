/**
 * SYS-CAL-009 — external calendar connections (Google / Outlook).
 *
 * A user connects a third-party calendar account over OAuth; we persist a {@link CalendarConnection}
 * (with the granted tokens) and periodically pull its events as a READ-ONLY overlay on the week grid.
 * This is provider-agnostic domain data — the OAuth/HTTP specifics live behind {@link CalendarConnector}
 * adapters, so the application layer never touches a provider SDK.
 */

/** The third-party providers we can connect to. */
export type CalendarProvider = 'google' | 'outlook';

/** Health of a connection: freshly linked/refreshing vs. its last pull failed (e.g. token expired). */
export type ConnectionStatus = 'connected' | 'error';

/** OAuth material for a connected account. Held server-side only — never sent to the browser. */
export interface OAuthTokens {
  accessToken: string;
  refreshToken?: string;
  /** Epoch ms at which `accessToken` expires, when the provider tells us. */
  expiresAt?: number;
  scope?: string;
}

/**
 * A linked third-party calendar. `id` is ours; `ownerEmail` is the webmail user who linked it (their
 * `cal:<owner>`); `accountEmail` is the external account. `color` is a UI token fragment used for the
 * overlay. `tokens` are sensitive and stripped before the record crosses to the client.
 */
export interface CalendarConnection {
  id: string;
  ownerEmail: string;
  provider: CalendarProvider;
  accountEmail: string;
  displayName: string;
  color: string;
  status: ConnectionStatus;
  createdAt: Date;
  tokens: OAuthTokens;
  /** Last error message when `status === 'error'`. */
  error?: string;
}

/** A read-only event pulled from an external provider for overlay on the grid. */
export interface ExternalCalendarEvent {
  connectionId: string;
  uid: string;
  title: string;
  start: Date;
  end: Date;
  allDay: boolean;
  location?: string;
}

/** Colours cycled through as calendars are added, so each overlay is visually distinct. */
export const CONNECTION_COLORS = ['highlight', 'success', 'warning', 'destructive'] as const;

/** Human label for a provider, e.g. for buttons and connection names. */
export function providerLabel(provider: CalendarProvider): string {
  return provider === 'google' ? 'Google Calendar' : 'Outlook Calendar';
}
