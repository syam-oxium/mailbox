import { describe, it, expect } from 'vitest';
import { StubDnsVerifier } from '../../src/adapters/outbound/in-memory';
import { HttpDomainConnectSettings } from '../../src/adapters/outbound/domain-connect-http';

const SETTINGS_JSON = {
  providerId: 'godaddy.com',
  providerName: 'GoDaddy',
  urlSyncUX: 'https://dcc.godaddy.com',
  urlAPI: 'https://api.domainconnect.gd.domaincontrol.com',
  urlControlPanel: 'https://dcc.godaddy.com/control/threadmail.space/dns',
};

const PUBLIC_ADDR = [{ address: '187.127.189.84', family: 4 }];

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' },
  });
}

/** Records the URLs fetched so tests can assert what went over the wire (or that nothing did). */
function recordingFetch(respond: (url: string) => Response): {
  urls: string[];
  fetchFn: typeof fetch;
} {
  const urls: string[] = [];
  const fetchFn: typeof fetch = async (input) => {
    const url = String(input);
    urls.push(url);
    return respond(url);
  };
  return { urls, fetchFn };
}

describe('HttpDomainConnectSettings (Domain Connect discovery)', () => {
  it('discovers settings via _domainconnect TXT → https settings endpoint', async () => {
    const dns = new StubDnsVerifier();
    dns.publishTxt('_domainconnect.threadmail.space', 'domainconnect.api.godaddy.com');
    const { urls, fetchFn } = recordingFetch(() => jsonResponse(SETTINGS_JSON));
    const adapter = new HttpDomainConnectSettings(dns, fetchFn, async () => PUBLIC_ADDR);

    const settings = await adapter.fetchSettings('threadmail.space');
    expect(settings).toEqual(SETTINGS_JSON);
    expect(urls).toEqual(['https://domainconnect.api.godaddy.com/v2/threadmail.space/settings']);
  });

  it('returns null when no _domainconnect TXT is published (no HTTP call)', async () => {
    const dns = new StubDnsVerifier();
    const { urls, fetchFn } = recordingFetch(() => jsonResponse(SETTINGS_JSON));
    const adapter = new HttpDomainConnectSettings(dns, fetchFn, async () => PUBLIC_ADDR);

    expect(await adapter.fetchSettings('threadmail.space')).toBeNull();
    expect(urls).toEqual([]);
  });

  it('returns null for a junk TXT hostname (no HTTP call)', async () => {
    const dns = new StubDnsVerifier();
    dns.publishTxt('_domainconnect.threadmail.space', 'not a hostname!! /../etc');
    const { urls, fetchFn } = recordingFetch(() => jsonResponse(SETTINGS_JSON));
    const adapter = new HttpDomainConnectSettings(dns, fetchFn, async () => PUBLIC_ADDR);

    expect(await adapter.fetchSettings('threadmail.space')).toBeNull();
    expect(urls).toEqual([]);
  });

  it('returns null when the API host resolves to a private address (SSRF guard)', async () => {
    const dns = new StubDnsVerifier();
    dns.publishTxt('_domainconnect.threadmail.space', 'internal.evil.example');
    const { urls, fetchFn } = recordingFetch(() => jsonResponse(SETTINGS_JSON));
    const adapter = new HttpDomainConnectSettings(dns, fetchFn, async () => [
      { address: '10.0.0.5', family: 4 },
    ]);

    expect(await adapter.fetchSettings('threadmail.space')).toBeNull();
    expect(urls).toEqual([]);
  });

  it('returns null (never throws) on HTTP 403 / 5xx', async () => {
    const dns = new StubDnsVerifier();
    dns.publishTxt('_domainconnect.threadmail.space', 'domainconnect.api.godaddy.com');
    for (const status of [403, 500, 503]) {
      const { fetchFn } = recordingFetch(() => jsonResponse({}, status));
      const adapter = new HttpDomainConnectSettings(dns, fetchFn, async () => PUBLIC_ADDR);
      await expect(adapter.fetchSettings('threadmail.space')).resolves.toBeNull();
    }
  });

  it('returns null when the response is not JSON', async () => {
    const dns = new StubDnsVerifier();
    dns.publishTxt('_domainconnect.threadmail.space', 'domainconnect.api.godaddy.com');
    const { fetchFn } = recordingFetch(
      () =>
        new Response('<html></html>', { status: 200, headers: { 'content-type': 'text/html' } }),
    );
    const adapter = new HttpDomainConnectSettings(dns, fetchFn, async () => PUBLIC_ADDR);

    expect(await adapter.fetchSettings('threadmail.space')).toBeNull();
  });

  it('returns null when the payload fails schema validation', async () => {
    const dns = new StubDnsVerifier();
    dns.publishTxt('_domainconnect.threadmail.space', 'domainconnect.api.godaddy.com');
    const { fetchFn } = recordingFetch(() =>
      jsonResponse({ providerName: 'No providerId/urlAPI' }),
    );
    const adapter = new HttpDomainConnectSettings(dns, fetchFn, async () => PUBLIC_ADDR);

    expect(await adapter.fetchSettings('threadmail.space')).toBeNull();
  });

  it('checkTemplateSupport: true on 200, false on 404, false for non-https urlAPI', async () => {
    const dns = new StubDnsVerifier();
    const { urls, fetchFn } = recordingFetch((url) =>
      url.includes('/services/threadmail') ? jsonResponse({}) : jsonResponse({}, 404),
    );
    const adapter = new HttpDomainConnectSettings(dns, fetchFn, async () => PUBLIC_ADDR);

    await expect(
      adapter.checkTemplateSupport(
        'https://api.domainconnect.gd.domaincontrol.com',
        'threadmail.space',
        'threadmail',
      ),
    ).resolves.toBe(true);
    expect(urls).toEqual([
      'https://api.domainconnect.gd.domaincontrol.com/v2/domainTemplates/providers/threadmail.space/services/threadmail',
    ]);

    await expect(
      adapter.checkTemplateSupport(
        'https://api.domainconnect.gd.domaincontrol.com',
        'threadmail.space',
        'unknown-service',
      ),
    ).resolves.toBe(false);

    await expect(
      adapter.checkTemplateSupport('http://plain.example.com', 'threadmail.space', 'threadmail'),
    ).resolves.toBe(false);
  });
});
