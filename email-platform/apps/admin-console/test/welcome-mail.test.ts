import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

// deliverWelcomeMail posts the rendered per-organisation welcome mail to webmail's internal
// inbound endpoint (the sole mailbox writer), authenticated with INBOUND_SECRET. Best-effort:
// every failure mode maps to a return value, never a throw.

const organizationForDomain = vi.fn(async (_domain: string): Promise<unknown> => ({
  id: 'org-acme',
  name: 'Acme Corp',
  website: 'https://acme.com',
  documents: [],
  signatureTemplate: '',
  welcomeEnabled: true,
  welcomeSubject: '',
  welcomeTemplate: '',
  createdAt: '2026-01-01T00:00:00.000Z',
}));

vi.mock('@app/lib/platform', () => ({
  platform: {
    identity: { service: { organizationForDomain: (d: string) => organizationForDomain(d) } },
  },
}));

import { deliverWelcomeMail } from '@app/lib/welcome-mail';

const jane = { email: 'jane@acme.com', displayName: 'Jane Doe', designation: 'CTO' };

const okResponse = (body: unknown = { delivered: 1, dropped: [] }): Response =>
  new Response(JSON.stringify(body), { status: 200 });

describe('deliverWelcomeMail', () => {
  const fetchMock = vi.fn(async (): Promise<Response> => okResponse());

  beforeEach(() => {
    vi.stubGlobal('fetch', fetchMock);
    vi.stubEnv('INBOUND_SECRET', 'sekret');
    vi.stubEnv('WEBMAIL_INBOUND_URL', 'http://webmail.test/api/inbound');
    fetchMock.mockClear();
    fetchMock.mockResolvedValue(okResponse());
    organizationForDomain.mockClear();
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
  });

  it('posts the rendered welcome mail with the shared secret', async () => {
    const result = await deliverWelcomeMail(jane);
    expect(result).toBe('sent');
    expect(organizationForDomain).toHaveBeenCalledWith('acme.com');

    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe('http://webmail.test/api/inbound');
    expect((init.headers as Record<string, string>)['x-inbound-secret']).toBe('sekret');
    const payload = JSON.parse(String(init.body)) as Record<string, unknown>;
    expect(payload.from).toBe('welcome@acme.com');
    expect(payload.to).toEqual(['jane@acme.com']);
    expect(payload.subject).toBe('Welcome to Acme Corp');
    expect(String(payload.body)).toContain('<strong>jane@acme.com</strong>');
    expect(String(payload.messageIdHeader)).toMatch(/^welcome-.+@acme\.com$/);
    // Bounded: a wedged webmail must never hold the Create-user action hostage.
    expect(init.signal).toBeInstanceOf(AbortSignal);
  });

  it('skips without a configured INBOUND_SECRET (local dev without webmail)', async () => {
    vi.stubEnv('INBOUND_SECRET', '');
    expect(await deliverWelcomeMail(jane)).toBe('skipped');
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('skips when the organisation disabled welcome emails', async () => {
    organizationForDomain.mockResolvedValueOnce({
      id: 'org-acme',
      name: 'Acme Corp',
      website: '',
      documents: [],
      signatureTemplate: '',
      welcomeEnabled: false,
      welcomeSubject: '',
      welcomeTemplate: '',
      createdAt: '',
    });
    expect(await deliverWelcomeMail(jane)).toBe('skipped');
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('reports failure when the endpoint rejects, drops the recipient, or is unreachable', async () => {
    fetchMock.mockResolvedValueOnce(new Response('unauthorized', { status: 401 }));
    expect(await deliverWelcomeMail(jane)).toBe('failed');

    fetchMock.mockResolvedValueOnce(okResponse({ delivered: 0, dropped: ['jane@acme.com'] }));
    expect(await deliverWelcomeMail(jane)).toBe('failed');

    fetchMock.mockRejectedValueOnce(new Error('ECONNREFUSED'));
    expect(await deliverWelcomeMail(jane)).toBe('failed');
  });

  it('never throws, even when the org lookup itself fails', async () => {
    organizationForDomain.mockRejectedValueOnce(new Error('store down'));
    expect(await deliverWelcomeMail(jane)).toBe('failed');
  });
});
