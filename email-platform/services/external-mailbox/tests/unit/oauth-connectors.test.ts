import { describe, expect, it } from 'vitest';
import {
  ConnectorNotConfiguredError,
  googleMailConnector,
  mailOAuthFromEnv,
  microsoftMailConnector,
} from '../../src/index';

describe('OAuth mail connectors (authorize URL construction)', () => {
  it('Google: consent URL carries the IMAP/SMTP scope, offline access, and state', () => {
    const url = new URL(
      googleMailConnector({ clientId: 'cid', clientSecret: 'sec' }).authorizeUrl({
        state: 'st-1',
        redirectUri: 'https://mail.example.com/api/mail/connect/gmail/callback',
      }),
    );
    expect(url.host).toBe('accounts.google.com');
    expect(url.searchParams.get('client_id')).toBe('cid');
    expect(url.searchParams.get('response_type')).toBe('code');
    expect(url.searchParams.get('scope')).toContain('https://mail.google.com/');
    expect(url.searchParams.get('scope')).toContain('email');
    expect(url.searchParams.get('access_type')).toBe('offline');
    expect(url.searchParams.get('prompt')).toBe('consent');
    expect(url.searchParams.get('state')).toBe('st-1');
    expect(url.searchParams.get('redirect_uri')).toBe(
      'https://mail.example.com/api/mail/connect/gmail/callback',
    );
  });

  it('Microsoft: consent URL carries the IMAP + SMTP scopes and offline_access', () => {
    const url = new URL(
      microsoftMailConnector({ clientId: 'cid', clientSecret: 'sec' }).authorizeUrl({
        state: 'st-2',
        redirectUri: 'https://mail.example.com/api/mail/connect/outlook/callback',
      }),
    );
    expect(url.host).toBe('login.microsoftonline.com');
    const scope = url.searchParams.get('scope') ?? '';
    expect(scope).toContain('https://outlook.office365.com/IMAP.AccessAsUser.All');
    expect(scope).toContain('https://outlook.office365.com/SMTP.Send');
    expect(scope).toContain('offline_access');
    expect(url.searchParams.get('state')).toBe('st-2');
  });

  it('throws ConnectorNotConfiguredError while unconfigured', () => {
    const bare = googleMailConnector({});
    expect(bare.isConfigured()).toBe(false);
    expect(() => bare.authorizeUrl({ state: 's', redirectUri: 'r' })).toThrow(
      ConnectorNotConfiguredError,
    );
  });

  it('mailOAuthFromEnv reads the GOOGLE_MAIL_/OUTLOOK_MAIL_ variables', () => {
    const [google, microsoft] = mailOAuthFromEnv({
      GOOGLE_MAIL_CLIENT_ID: 'g',
      GOOGLE_MAIL_CLIENT_SECRET: 'gs',
    });
    expect(google!.provider).toBe('gmail');
    expect(google!.isConfigured()).toBe(true);
    expect(microsoft!.provider).toBe('outlook');
    expect(microsoft!.isConfigured()).toBe(false);
  });
});
