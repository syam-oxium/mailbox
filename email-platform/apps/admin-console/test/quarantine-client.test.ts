import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

const listQuarantine = vi.fn();
const releaseQuarantine = vi.fn();
const denyQuarantine = vi.fn();

vi.mock('@app/lib/platform', () => ({
  platform: {
    inbound: {
      listQuarantine: (...a: unknown[]) => listQuarantine(...a),
      releaseQuarantine: (...a: unknown[]) => releaseQuarantine(...a),
      denyQuarantine: (...a: unknown[]) => denyQuarantine(...a),
    },
  },
}));

import {
  listQuarantineEntries,
  reviewQuarantineEntry,
  quarantineSource,
} from '@app/lib/quarantine-client';

const fetchMock = vi.fn();

beforeEach(() => {
  vi.stubGlobal('fetch', fetchMock);
  fetchMock.mockReset();
  listQuarantine.mockReset();
  releaseQuarantine.mockReset();
  denyQuarantine.mockReset();
  delete process.env.WEBMAIL_INTERNAL_URL;
  delete process.env.WEBMAIL_INBOUND_URL;
  delete process.env.INBOUND_SECRET;
});
afterEach(() => {
  vi.unstubAllGlobals();
});

describe('quarantine-client / source resolution', () => {
  it('is local without a webmail URL + secret, webmail with them', () => {
    expect(quarantineSource()).toBe('local');
    process.env.INBOUND_SECRET = 's';
    process.env.WEBMAIL_INTERNAL_URL = 'http://webmail:3000';
    expect(quarantineSource()).toBe('webmail');
  });

  it('derives the base from WEBMAIL_INBOUND_URL when no explicit internal URL is set', async () => {
    process.env.INBOUND_SECRET = 's3cret';
    process.env.WEBMAIL_INBOUND_URL = 'http://webmail:3000/api/inbound';
    fetchMock.mockResolvedValue(new Response(JSON.stringify({ entries: [] }), { status: 200 }));
    await listQuarantineEntries();
    const [url, init] = fetchMock.mock.calls[0]!;
    expect(url).toBe('http://webmail:3000/api/quarantine');
    expect((init as RequestInit).headers).toMatchObject({ 'x-inbound-secret': 's3cret' });
  });
});

describe('quarantine-client / webmail mode', () => {
  beforeEach(() => {
    process.env.INBOUND_SECRET = 's3cret';
    process.env.WEBMAIL_INTERNAL_URL = 'http://webmail:3000';
  });

  it('lists entries from webmail', async () => {
    fetchMock.mockResolvedValue(
      new Response(
        JSON.stringify({
          entries: [
            {
              id: 'q-1',
              messageId: 'm@x',
              reason: 'auth:dmarc-fail',
              state: 'pending_review',
              quarantinedAt: '2026-08-01T00:00:00.000Z',
              hasContent: true,
            },
          ],
        }),
        { status: 200 },
      ),
    );
    const { source, entries } = await listQuarantineEntries();
    expect(source).toBe('webmail');
    expect(entries).toHaveLength(1);
    expect(entries[0]?.id).toBe('q-1');
    expect(listQuarantine).not.toHaveBeenCalled();
  });

  it('review POSTs action/id/reviewer and returns the delivery result', async () => {
    fetchMock.mockResolvedValue(
      new Response(JSON.stringify({ ok: true, delivered: 2, dropped: [] }), { status: 200 }),
    );
    const result = await reviewQuarantineEntry('release', 'q-1', 'admin@acme.com', 'fp');
    expect(result).toEqual({ ok: true, delivered: 2, dropped: [] });
    const [url, init] = fetchMock.mock.calls[0]!;
    expect(url).toBe('http://webmail:3000/api/quarantine');
    expect(JSON.parse((init as RequestInit).body as string)).toEqual({
      action: 'release',
      id: 'q-1',
      reviewer: 'admin@acme.com',
      note: 'fp',
    });
  });

  it('surfaces webmail plain-text refusals (403) as the error message', async () => {
    fetchMock.mockResolvedValue(
      new Response('intruder@x is not a named quarantine reviewer', { status: 403 }),
    );
    const result = await reviewQuarantineEntry('release', 'q-1', 'intruder@x');
    expect(result.ok).toBe(false);
    expect(result.error).toContain('not a named quarantine reviewer');
  });

  it('surfaces a 502 redelivery failure JSON error', async () => {
    fetchMock.mockResolvedValue(
      new Response(JSON.stringify({ ok: false, error: 'retained content missing' }), {
        status: 502,
      }),
    );
    const result = await reviewQuarantineEntry('release', 'q-1', 'admin@acme.com');
    expect(result).toMatchObject({ ok: false, error: 'retained content missing' });
  });
});

describe('quarantine-client / local fallback (unconfigured)', () => {
  it('lists from the in-process store and maps Dates to ISO', async () => {
    listQuarantine.mockResolvedValue([
      {
        id: 'q-local',
        messageId: 'm@x',
        reason: 'seeded',
        state: 'pending_review',
        quarantinedAt: new Date('2026-08-01T00:00:00Z'),
      },
    ]);
    const { source, entries } = await listQuarantineEntries();
    expect(source).toBe('local');
    expect(entries[0]).toMatchObject({
      id: 'q-local',
      quarantinedAt: '2026-08-01T00:00:00.000Z',
      hasContent: false,
    });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('reviews against the in-process service and maps refusals to {ok:false}', async () => {
    releaseQuarantine.mockRejectedValue(new Error('x is not a named quarantine reviewer'));
    const denied = await reviewQuarantineEntry('release', 'q-local', 'x');
    expect(denied.ok).toBe(false);
    expect(denied.error).toContain('not a named quarantine reviewer');

    denyQuarantine.mockResolvedValue({});
    const ok = await reviewQuarantineEntry('deny', 'q-local', 'admin@acme.com');
    expect(ok.ok).toBe(true);
  });
});
