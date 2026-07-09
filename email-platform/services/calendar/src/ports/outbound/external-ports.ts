import type {
  CalendarConnection,
  CalendarProvider,
  ExternalCalendarEvent,
  OAuthTokens,
} from '../../domain/external-calendar';

/** Persistence for {@link CalendarConnection} records (one file/table across all users). */
export interface CalendarConnectionRepo {
  put(connection: CalendarConnection): Promise<void>;
  get(id: string): Promise<CalendarConnection | null>;
  listByOwner(ownerEmail: string): Promise<CalendarConnection[]>;
  remove(id: string): Promise<void>;
}

/** Where the provider should send the user back after consent. */
export interface AuthorizeInput {
  /** Opaque anti-CSRF value echoed back to the callback. */
  state: string;
  /** Absolute callback URL registered with the provider. */
  redirectUri: string;
}

/**
 * A provider-specific OAuth + calendar-read adapter. `isConfigured()` gates the whole flow on the
 * deployment having supplied client credentials, so the UI can show a clear "set up credentials"
 * state instead of dead buttons. Adapters throw {@link ConnectorNotConfiguredError} if called while
 * unconfigured.
 */
export interface CalendarConnector {
  readonly provider: CalendarProvider;
  /** True when this deployment has the client id/secret this provider needs. */
  isConfigured(): boolean;
  /** The provider's OAuth consent URL to redirect the user to. */
  authorizeUrl(input: AuthorizeInput): string;
  /** Exchange an authorization `code` for tokens plus the connected account's email. */
  exchangeCode(input: {
    code: string;
    redirectUri: string;
  }): Promise<{ tokens: OAuthTokens; accountEmail: string }>;
  /** Pull events in `[from, to)` for a connected account (read-only). */
  listEvents(input: {
    tokens: OAuthTokens;
    from: Date;
    to: Date;
  }): Promise<ExternalCalendarEvent[]>;
}

/** Thrown when a connector method is invoked but the deployment hasn't configured its credentials. */
export class ConnectorNotConfiguredError extends Error {
  constructor(readonly provider: CalendarProvider) {
    super(`${provider} calendar connector is not configured`);
    this.name = 'ConnectorNotConfiguredError';
  }
}
