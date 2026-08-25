import type {
  CalendarProvider,
  ExternalCalendarEvent,
  OAuthTokens,
} from '../../domain/external-calendar';
import {
  ConnectorNotConfiguredError,
  type AuthorizeInput,
  type CalendarConnector,
} from '../../ports/outbound/external-ports';

/** Client credentials for one provider, supplied by the deployment (env). */
export interface ConnectorConfig {
  clientId?: string;
  clientSecret?: string;
}

/** Static, provider-specific OAuth + calendar-API details. */
interface ProviderSpec {
  provider: CalendarProvider;
  authEndpoint: string;
  tokenEndpoint: string;
  scope: string;
  /** Extra authorize params (Google needs offline access + a consent prompt to get a refresh token). */
  authExtras: Record<string, string>;
  accountEmail(accessToken: string): Promise<string>;
  events(accessToken: string, from: Date, to: Date): Promise<ExternalCalendarEvent[]>;
}

/**
 * Deadline for every call to an external OAuth/calendar provider. `fetch` has NO default timeout, so
 * a provider that accepts the connection and then stalls holds the Next.js request handler open
 * indefinitely — the user's tab spins, the worker is occupied, and nothing in the logs says why.
 * A bounded wait turns a provider outage into a fast, reportable error.
 */
const PROVIDER_TIMEOUT_MS = 15_000;

const jsonHeaders = (accessToken: string) => ({
  Authorization: `Bearer ${accessToken}`,
  Accept: 'application/json',
});

async function getJson(url: string, accessToken: string): Promise<unknown> {
  const res = await fetch(url, {
    headers: jsonHeaders(accessToken),
    signal: AbortSignal.timeout(PROVIDER_TIMEOUT_MS),
  });
  if (!res.ok) throw new Error(`calendar provider request failed (${res.status})`);
  return res.json();
}

const GOOGLE: ProviderSpec = {
  provider: 'google',
  authEndpoint: 'https://accounts.google.com/o/oauth2/v2/auth',
  tokenEndpoint: 'https://oauth2.googleapis.com/token',
  scope: 'openid email https://www.googleapis.com/auth/calendar.readonly',
  authExtras: { access_type: 'offline', prompt: 'consent' },
  async accountEmail(accessToken) {
    const info = (await getJson(
      'https://openidconnect.googleapis.com/v1/userinfo',
      accessToken,
    )) as { email?: string };
    return info.email ?? '';
  },
  async events(accessToken, from, to) {
    const url = new URL('https://www.googleapis.com/calendar/v3/calendars/primary/events');
    url.searchParams.set('timeMin', from.toISOString());
    url.searchParams.set('timeMax', to.toISOString());
    url.searchParams.set('singleEvents', 'true');
    url.searchParams.set('orderBy', 'startTime');
    const data = (await getJson(url.toString(), accessToken)) as {
      items?: {
        id: string;
        summary?: string;
        location?: string;
        start?: { dateTime?: string; date?: string };
        end?: { dateTime?: string; date?: string };
      }[];
    };
    return (data.items ?? []).map((e) => {
      const allDay = !e.start?.dateTime;
      return {
        connectionId: '',
        uid: e.id,
        title: e.summary ?? '(no title)',
        start: new Date(e.start?.dateTime ?? `${e.start?.date}T00:00:00Z`),
        end: new Date(e.end?.dateTime ?? `${e.end?.date}T00:00:00Z`),
        allDay,
        location: e.location,
      };
    });
  },
};

const OUTLOOK: ProviderSpec = {
  provider: 'outlook',
  authEndpoint: 'https://login.microsoftonline.com/common/oauth2/v2.0/authorize',
  tokenEndpoint: 'https://login.microsoftonline.com/common/oauth2/v2.0/token',
  scope: 'openid email offline_access https://graph.microsoft.com/Calendars.Read',
  authExtras: {},
  async accountEmail(accessToken) {
    const me = (await getJson('https://graph.microsoft.com/v1.0/me', accessToken)) as {
      mail?: string;
      userPrincipalName?: string;
    };
    return me.mail ?? me.userPrincipalName ?? '';
  },
  async events(accessToken, from, to) {
    const url = new URL('https://graph.microsoft.com/v1.0/me/calendarView');
    url.searchParams.set('startDateTime', from.toISOString());
    url.searchParams.set('endDateTime', to.toISOString());
    const data = (await getJson(url.toString(), accessToken)) as {
      value?: {
        id: string;
        subject?: string;
        isAllDay?: boolean;
        location?: { displayName?: string };
        start?: { dateTime?: string };
        end?: { dateTime?: string };
      }[];
    };
    return (data.value ?? []).map((e) => ({
      connectionId: '',
      uid: e.id,
      title: e.subject ?? '(no title)',
      start: new Date(`${e.start?.dateTime ?? ''}Z`),
      end: new Date(`${e.end?.dateTime ?? ''}Z`),
      allDay: e.isAllDay ?? false,
      location: e.location?.displayName,
    }));
  },
};

/**
 * OAuth2 authorization-code connector shared by Google and Outlook — differing only in the
 * {@link ProviderSpec}. Every method that talks to the provider first asserts the deployment supplied
 * client credentials; otherwise it throws {@link ConnectorNotConfiguredError} so the UI can surface a
 * "set up credentials" state rather than failing opaquely.
 */
class OAuthCalendarConnector implements CalendarConnector {
  constructor(
    private readonly spec: ProviderSpec,
    private readonly config: ConnectorConfig,
  ) {}

  get provider(): CalendarProvider {
    return this.spec.provider;
  }

  isConfigured(): boolean {
    return Boolean(this.config.clientId && this.config.clientSecret);
  }

  private assertConfigured(): void {
    if (!this.isConfigured()) throw new ConnectorNotConfiguredError(this.spec.provider);
  }

  authorizeUrl({ state, redirectUri }: AuthorizeInput): string {
    this.assertConfigured();
    const url = new URL(this.spec.authEndpoint);
    url.searchParams.set('client_id', this.config.clientId!);
    url.searchParams.set('redirect_uri', redirectUri);
    url.searchParams.set('response_type', 'code');
    url.searchParams.set('scope', this.spec.scope);
    url.searchParams.set('state', state);
    for (const [k, v] of Object.entries(this.spec.authExtras)) url.searchParams.set(k, v);
    return url.toString();
  }

  async exchangeCode({
    code,
    redirectUri,
  }: {
    code: string;
    redirectUri: string;
  }): Promise<{ tokens: OAuthTokens; accountEmail: string }> {
    this.assertConfigured();
    const body = new URLSearchParams({
      client_id: this.config.clientId!,
      client_secret: this.config.clientSecret!,
      code,
      redirect_uri: redirectUri,
      grant_type: 'authorization_code',
    });
    const res = await fetch(this.spec.tokenEndpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body,
      signal: AbortSignal.timeout(PROVIDER_TIMEOUT_MS),
    });
    if (!res.ok) throw new Error(`token exchange failed (${res.status})`);
    const json = (await res.json()) as {
      access_token: string;
      refresh_token?: string;
      expires_in?: number;
      scope?: string;
    };
    const tokens: OAuthTokens = {
      accessToken: json.access_token,
      refreshToken: json.refresh_token,
      expiresAt: json.expires_in ? Date.now() + json.expires_in * 1000 : undefined,
      scope: json.scope,
    };
    const accountEmail = await this.spec.accountEmail(tokens.accessToken);
    return { tokens, accountEmail };
  }

  listEvents({
    tokens,
    from,
    to,
  }: {
    tokens: OAuthTokens;
    from: Date;
    to: Date;
  }): Promise<ExternalCalendarEvent[]> {
    this.assertConfigured();
    return this.spec.events(tokens.accessToken, from, to);
  }
}

/** Build the Google connector from a config (typically read from env). */
export function googleConnector(config: ConnectorConfig): CalendarConnector {
  return new OAuthCalendarConnector(GOOGLE, config);
}

/** Build the Outlook connector from a config (typically read from env). */
export function outlookConnector(config: ConnectorConfig): CalendarConnector {
  return new OAuthCalendarConnector(OUTLOOK, config);
}

/** Convenience: build both connectors from an env-like record. */
export function connectorsFromEnv(env: Record<string, string | undefined>): CalendarConnector[] {
  return [
    googleConnector({
      clientId: env.GOOGLE_CALENDAR_CLIENT_ID,
      clientSecret: env.GOOGLE_CALENDAR_CLIENT_SECRET,
    }),
    outlookConnector({
      clientId: env.OUTLOOK_CALENDAR_CLIENT_ID,
      clientSecret: env.OUTLOOK_CALENDAR_CLIENT_SECRET,
    }),
  ];
}
