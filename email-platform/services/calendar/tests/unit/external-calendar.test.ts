import { describe, it, expect } from 'vitest';
import { FakeClock } from '@email-platform/testkit';
import {
  ExternalCalendarService,
  InMemoryConnectionRepo,
  SequentialIds,
  ConnectorNotConfiguredError,
  googleConnector,
  connectorsFromEnv,
  type CalendarConnector,
  type CalendarProvider,
  type ExternalCalendarEvent,
  type OAuthTokens,
} from '../../src/index';

/** A test double for a provider connector — no real network. */
class FakeConnector implements CalendarConnector {
  constructor(
    readonly provider: CalendarProvider,
    private readonly opts: {
      configured?: boolean;
      events?: ExternalCalendarEvent[];
      failList?: boolean;
    } = {},
  ) {}
  isConfigured(): boolean {
    return this.opts.configured ?? true;
  }
  authorizeUrl({ state, redirectUri }: { state: string; redirectUri: string }): string {
    if (!this.isConfigured()) throw new ConnectorNotConfiguredError(this.provider);
    return `https://fake/${this.provider}/auth?state=${state}&redirect=${encodeURIComponent(redirectUri)}`;
  }
  async exchangeCode({
    code,
  }: {
    code: string;
  }): Promise<{ tokens: OAuthTokens; accountEmail: string }> {
    return { tokens: { accessToken: `tok-${code}` }, accountEmail: `${this.provider}@example.com` };
  }
  async listEvents(): Promise<ExternalCalendarEvent[]> {
    if (this.opts.failList) throw new Error('boom');
    return this.opts.events ?? [];
  }
}

function service(connectors: CalendarConnector[]) {
  const repo = new InMemoryConnectionRepo();
  const svc = new ExternalCalendarService({
    repo,
    connectors,
    ids: new SequentialIds(),
    clock: new FakeClock(new Date('2026-07-05T00:00:00Z')),
  });
  return { svc, repo };
}

describe('ExternalCalendarService', () => {
  it('reports which providers are configured', () => {
    const { svc } = service([
      new FakeConnector('google', { configured: true }),
      new FakeConnector('outlook', { configured: false }),
    ]);
    expect(svc.providers()).toEqual([
      { provider: 'google', label: 'Google Calendar', configured: true },
      { provider: 'outlook', label: 'Outlook Calendar', configured: false },
    ]);
  });

  it('beginConnect returns the provider consent URL, or throws when unconfigured', () => {
    const { svc } = service([new FakeConnector('google', { configured: false })]);
    expect(() =>
      svc.beginConnect({ provider: 'google', state: 's', redirectUri: 'https://app/cb' }),
    ).toThrow(ConnectorNotConfiguredError);

    const { svc: ok } = service([new FakeConnector('google')]);
    expect(
      ok.beginConnect({ provider: 'google', state: 's1', redirectUri: 'https://app/cb' }),
    ).toBe('https://fake/google/auth?state=s1&redirect=https%3A%2F%2Fapp%2Fcb');
  });

  it('completeConnect persists a connection and cycles colours', async () => {
    const { svc, repo } = service([new FakeConnector('google'), new FakeConnector('outlook')]);
    const a = await svc.completeConnect({
      ownerEmail: 'me@acme.com',
      provider: 'google',
      code: 'abc',
      redirectUri: 'https://app/cb',
    });
    expect(a.accountEmail).toBe('google@example.com');
    expect(a.displayName).toBe('Google Calendar · google@example.com');
    expect(a.color).toBe('highlight');
    expect(a.tokens.accessToken).toBe('tok-abc');

    const b = await svc.completeConnect({
      ownerEmail: 'me@acme.com',
      provider: 'outlook',
      code: 'xyz',
      redirectUri: 'https://app/cb',
    });
    expect(b.color).toBe('success'); // second colour in the cycle
    expect(await repo.listByOwner('me@acme.com')).toHaveLength(2);
  });

  it('removeConnection enforces ownership', async () => {
    const { svc } = service([new FakeConnector('google')]);
    const conn = await svc.completeConnect({
      ownerEmail: 'me@acme.com',
      provider: 'google',
      code: 'c',
      redirectUri: 'https://app/cb',
    });
    await expect(
      svc.removeConnection({ ownerEmail: 'someone@else.com', id: conn.id }),
    ).rejects.toThrow();
    await svc.removeConnection({ ownerEmail: 'me@acme.com', id: conn.id });
    expect(await svc.listConnections('me@acme.com')).toHaveLength(0);
  });

  it('overlayEvents aggregates events and stamps the connection id', async () => {
    const event: ExternalCalendarEvent = {
      connectionId: '',
      uid: 'g1',
      title: 'Standup',
      start: new Date('2026-07-06T09:00:00Z'),
      end: new Date('2026-07-06T09:15:00Z'),
      allDay: false,
    };
    const { svc } = service([new FakeConnector('google', { events: [event] })]);
    const conn = await svc.completeConnect({
      ownerEmail: 'me@acme.com',
      provider: 'google',
      code: 'c',
      redirectUri: 'https://app/cb',
    });
    const overlay = await svc.overlayEvents({
      ownerEmail: 'me@acme.com',
      from: new Date('2026-07-05T00:00:00Z'),
      to: new Date('2026-07-12T00:00:00Z'),
    });
    expect(overlay).toHaveLength(1);
    expect(overlay[0]?.connectionId).toBe(conn.id);
    expect(overlay[0]?.title).toBe('Standup');
  });

  it('overlayEvents marks a failing connection as error without throwing', async () => {
    const { svc, repo } = service([new FakeConnector('google', { failList: true })]);
    const conn = await svc.completeConnect({
      ownerEmail: 'me@acme.com',
      provider: 'google',
      code: 'c',
      redirectUri: 'https://app/cb',
    });
    const overlay = await svc.overlayEvents({
      ownerEmail: 'me@acme.com',
      from: new Date('2026-07-05T00:00:00Z'),
      to: new Date('2026-07-12T00:00:00Z'),
    });
    expect(overlay).toEqual([]);
    expect((await repo.get(conn.id))?.status).toBe('error');
  });
});

describe('OAuth connectors', () => {
  it('googleConnector builds a valid consent URL from config', () => {
    const connector = googleConnector({ clientId: 'cid', clientSecret: 'secret' });
    expect(connector.isConfigured()).toBe(true);
    const url = new URL(
      connector.authorizeUrl({ state: 'st', redirectUri: 'https://app/api/calendar/cb' }),
    );
    expect(url.origin + url.pathname).toBe('https://accounts.google.com/o/oauth2/v2/auth');
    expect(url.searchParams.get('client_id')).toBe('cid');
    expect(url.searchParams.get('state')).toBe('st');
    expect(url.searchParams.get('access_type')).toBe('offline');
    expect(url.searchParams.get('scope')).toContain('calendar.readonly');
  });

  it('connectorsFromEnv yields unconfigured connectors when creds are absent', () => {
    const [google, outlook] = connectorsFromEnv({});
    expect(google?.isConfigured()).toBe(false);
    expect(outlook?.isConfigured()).toBe(false);
    expect(() => google?.authorizeUrl({ state: 's', redirectUri: 'https://app/cb' })).toThrow(
      ConnectorNotConfiguredError,
    );
  });
});
