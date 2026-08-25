import type { ExternalMailProvider, OAuthTokens } from '../../domain/external-account';
import {
  ConnectorNotConfiguredError,
  type MailOAuthConnector,
} from '../../ports/outbound/external-ports';

/** Client credentials for one provider, supplied by the deployment (env). */
export interface MailOAuthConfig {
  clientId?: string;
  clientSecret?: string;
}

/**
 * Static, provider-specific OAuth details. The scopes are the IMAP/SMTP (XOAUTH2) grants — after the
 * user approves them on the provider's consent screen, we can read and send their mail over the
 * standard protocols without ever seeing a password.
 */
interface ProviderSpec {
  provider: ExternalMailProvider;
  authEndpoint: string;
  tokenEndpoint: string;
  scope: string;
  /** Extra authorize params (Google needs offline access + a consent prompt to get a refresh token). */
  authExtras: Record<string, string>;
}

const GOOGLE: ProviderSpec = {
  provider: 'gmail',
  authEndpoint: 'https://accounts.google.com/o/oauth2/v2/auth',
  tokenEndpoint: 'https://oauth2.googleapis.com/token',
  // `https://mail.google.com/` is Google's IMAP/SMTP (XOAUTH2) scope; openid+email give us the
  // signed-in address via the id_token without an extra API call.
  scope: 'openid email https://mail.google.com/',
  authExtras: { access_type: 'offline', prompt: 'consent' },
};

const MICROSOFT: ProviderSpec = {
  provider: 'outlook',
  authEndpoint: 'https://login.microsoftonline.com/common/oauth2/v2.0/authorize',
  tokenEndpoint: 'https://login.microsoftonline.com/common/oauth2/v2.0/token',
  scope:
    'openid email offline_access https://outlook.office365.com/IMAP.AccessAsUser.All https://outlook.office365.com/SMTP.Send',
  authExtras: {},
};

interface TokenResponse {
  access_token: string;
  refresh_token?: string;
  expires_in?: number;
  scope?: string;
  id_token?: string;
}

/** Extract the signed-in email from an OIDC id_token (both providers include it with `openid email`). */
function emailFromIdToken(idToken: string | undefined): string {
  if (!idToken) return '';
  try {
    const payload = JSON.parse(
      Buffer.from(idToken.split('.')[1] ?? '', 'base64url').toString(),
    ) as {
      email?: string;
      preferred_username?: string;
    };
    return payload.email ?? payload.preferred_username ?? '';
  } catch {
    return '';
  }
}

/**
 * OAuth2 authorization-code connector shared by Google and Microsoft — differing only in the
 * {@link ProviderSpec}. Mirrors the external-calendar connector: unconfigured deployments get a
 * clear {@link ConnectorNotConfiguredError} instead of an opaque failure.
 */
class OAuthMailConnector implements MailOAuthConnector {
  constructor(
    private readonly spec: ProviderSpec,
    private readonly config: MailOAuthConfig,
  ) {}

  get provider(): ExternalMailProvider {
    return this.spec.provider;
  }

  isConfigured(): boolean {
    return Boolean(this.config.clientId && this.config.clientSecret);
  }

  private assertConfigured(): void {
    if (!this.isConfigured()) throw new ConnectorNotConfiguredError(this.spec.provider);
  }

  authorizeUrl({ state, redirectUri }: { state: string; redirectUri: string }): string {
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

  /**
   * Deadline for the provider token endpoint. `fetch` has NO default timeout, so a provider that
   * accepts the connection and then stalls holds this request handler open indefinitely.
   */
  private static readonly TIMEOUT_MS = 15_000;

  private async tokenRequest(params: Record<string, string>): Promise<TokenResponse> {
    const body = new URLSearchParams({
      client_id: this.config.clientId!,
      client_secret: this.config.clientSecret!,
      ...params,
    });
    const res = await fetch(this.spec.tokenEndpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body,
      signal: AbortSignal.timeout(OAuthMailConnector.TIMEOUT_MS),
    });
    if (!res.ok) throw new Error(`token request failed (${res.status})`);
    return (await res.json()) as TokenResponse;
  }

  private toTokens(json: TokenResponse, previous?: OAuthTokens): OAuthTokens {
    return {
      accessToken: json.access_token,
      // Providers often omit the refresh token on renewals — keep the one we already hold.
      refreshToken: json.refresh_token ?? previous?.refreshToken,
      expiresAt: json.expires_in ? Date.now() + json.expires_in * 1000 : undefined,
      scope: json.scope ?? previous?.scope,
    };
  }

  async exchangeCode({
    code,
    redirectUri,
  }: {
    code: string;
    redirectUri: string;
  }): Promise<{ tokens: OAuthTokens; accountEmail: string }> {
    this.assertConfigured();
    const json = await this.tokenRequest({
      code,
      redirect_uri: redirectUri,
      grant_type: 'authorization_code',
    });
    return { tokens: this.toTokens(json), accountEmail: emailFromIdToken(json.id_token) };
  }

  async refresh(tokens: OAuthTokens): Promise<OAuthTokens> {
    this.assertConfigured();
    if (!tokens.refreshToken) throw new Error('no refresh token — reconnect the account');
    const json = await this.tokenRequest({
      refresh_token: tokens.refreshToken,
      grant_type: 'refresh_token',
    });
    return this.toTokens(json, tokens);
  }
}

/** Build the Gmail connector from a config (typically read from env). */
export function googleMailConnector(config: MailOAuthConfig): MailOAuthConnector {
  return new OAuthMailConnector(GOOGLE, config);
}

/** Build the Outlook/Hotmail connector from a config (typically read from env). */
export function microsoftMailConnector(config: MailOAuthConfig): MailOAuthConnector {
  return new OAuthMailConnector(MICROSOFT, config);
}

/** Convenience: build both connectors from an env-like record. */
export function mailOAuthFromEnv(env: Record<string, string | undefined>): MailOAuthConnector[] {
  return [
    googleMailConnector({
      clientId: env.GOOGLE_MAIL_CLIENT_ID,
      clientSecret: env.GOOGLE_MAIL_CLIENT_SECRET,
    }),
    microsoftMailConnector({
      clientId: env.OUTLOOK_MAIL_CLIENT_ID,
      clientSecret: env.OUTLOOK_MAIL_CLIENT_SECRET,
    }),
  ];
}
