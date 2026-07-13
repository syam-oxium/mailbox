import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  FileStampBlobStore,
  FileStampRepo,
  HttpEStampGateway,
  type StampRecord,
} from '../../src/index';

function tmp(): string {
  return mkdtempSync(join(tmpdir(), 'estamp-test-'));
}

const STAMP: StampRecord = {
  id: 'stamp-1',
  ownerId: 'owner@acme.com',
  documentType: 'CONTRACT',
  stampValue: 500,
  currency: 'INR',
  payableState: 'KL',
  parties: ['A', 'B'],
  status: 'acquired',
  provider: 'simulated',
  certificate: {
    certificateNumber: 'IN-EST/KL/2026/ABCD',
    issuedBy: 'e-Stamp (simulated) — KL',
    issuedAt: '2026-07-14T10:00:00.000Z',
    validUntil: '2027-07-14T10:00:00.000Z',
  },
  createdAt: '2026-07-14T10:00:00.000Z',
  updatedAt: '2026-07-14T10:00:00.000Z',
};

describe('file stores', () => {
  it('round-trips stamps across instances and scopes by owner', async () => {
    const dir = tmp();
    await new FileStampRepo(dir).save(STAMP);
    const again = new FileStampRepo(dir);
    expect(await again.get('stamp-1')).toMatchObject({ payableState: 'KL' });
    expect((await again.listByOwner('owner@acme.com')).length).toBe(1);
    expect(await again.listByOwner('nobody@x.com')).toEqual([]);
  });

  it('stores blob bytes with metadata and validates ids', async () => {
    const store = new FileStampBlobStore(tmp());
    const bytes = new TextEncoder().encode('%PDF-1.4 estamp');
    const put = await store.put(bytes, { contentType: 'application/pdf', filename: 'e.pdf' });
    const got = await store.get(put.id);
    expect(got?.filename).toBe('e.pdf');
    expect(await store.get('../etc/passwd')).toBeNull();
    await store.delete(put.id);
    expect(await store.get(put.id)).toBeNull();
  });
});

describe('HttpEStampGateway (reference API contract)', () => {
  interface Call {
    url: string;
    init?: RequestInit;
  }

  function fakeFetch(
    handler: (url: string, init?: RequestInit) => { status?: number; body: unknown },
  ) {
    const calls: Call[] = [];
    const impl = (async (input: string | URL | Request, init?: RequestInit) => {
      const url = String(input);
      calls.push({ url, init });
      const result = handler(url, init);
      return new Response(JSON.stringify(result.body), {
        status: result.status ?? 200,
        headers: { 'Content-Type': 'application/json' },
      });
    }) as typeof fetch;
    return { impl, calls };
  }

  function gatewayWith(handler: Parameters<typeof fakeFetch>[0], nowMs?: () => number) {
    const { impl, calls } = fakeFetch(handler);
    const gateway = new HttpEStampGateway({
      apiBaseUrl: 'https://api.estamp.test/',
      clientId: 'cid',
      clientSecret: 'secret',
      fetchImpl: impl,
      ...(nowMs ? { nowMs } : {}),
    });
    return { gateway, calls };
  }

  it('acquires a token once and reuses it across calls (5-minute buffer)', async () => {
    let now = 1_000_000;
    const { gateway, calls } = gatewayWith(
      (url) => {
        if (url.endsWith('/oauth/token')) {
          return { body: { access_token: 'tok-1', expires_in: 3600 } };
        }
        return { body: { stamp_id: 'GW_1', status: 'PENDING', payment_url: 'https://pay/x' } };
      },
      () => now,
    );

    const first = await gateway.acquire({
      documentType: 'CONTRACT',
      stampValue: 500,
      payableState: 'KL',
      payeeReference: 'owner@acme.com',
      parties: ['A'],
    });
    expect(first).toMatchObject({ gatewayStampId: 'GW_1', status: 'pending' });

    now += 60 * 60 * 1000 - 400_000; // still inside the expiry buffer window
    await gateway.acquire({
      documentType: 'CONTRACT',
      stampValue: 500,
      payableState: 'KL',
      payeeReference: 'owner@acme.com',
      parties: ['A'],
    });
    const tokenCalls = calls.filter((c) => c.url.endsWith('/oauth/token'));
    expect(tokenCalls).toHaveLength(1);

    now += 200_000; // within 5 minutes of expiry → token refreshes
    await gateway.getStatus('GW_1');
    expect(calls.filter((c) => c.url.endsWith('/oauth/token'))).toHaveLength(2);
  });

  it('maps provider statuses and payloads to the domain shape', async () => {
    const { gateway } = gatewayWith((url) => {
      if (url.endsWith('/oauth/token')) return { body: { access_token: 't', expires_in: 3600 } };
      if (url.includes('/status')) {
        return {
          body: {
            status: 'ACQUIRED',
            certificate: {
              stamp_certificate_number: 'KL/2026/001/12345',
              issued_at: '2026-07-14T14:30:00+0530',
              issued_by: 'Department of Registration, Kerala',
              valid_until: '2027-07-14T23:59:59+0530',
            },
            receipt: { receipt_id: 'RCPT_1', pdf_url: 'https://r/1', receipt_hash: 'sha256:a' },
          },
        };
      }
      return { body: {} };
    });
    const status = await gateway.getStatus('GW_1');
    expect(status.status).toBe('acquired');
    expect(status.certificate?.certificateNumber).toBe('KL/2026/001/12345');
    expect(status.receipt?.receiptUrl).toBe('https://r/1');
  });

  it('treats unknown provider statuses as pending and surfaces failures', async () => {
    const { gateway } = gatewayWith((url) => {
      if (url.endsWith('/oauth/token')) return { body: { access_token: 't', expires_in: 3600 } };
      if (url.includes('GW_ODD')) return { body: { status: 'IN_REVIEW' } };
      return { body: { status: 'FAILED', reason: 'payment timeout' } };
    });
    expect((await gateway.getStatus('GW_ODD')).status).toBe('pending');
    const failed = await gateway.getStatus('GW_BAD');
    expect(failed.status).toBe('failed');
    expect(failed.failureReason).toBe('payment timeout');
  });

  it('captures a certificate from a synchronously-settling acquire response', async () => {
    const { gateway } = gatewayWith((url) => {
      if (url.endsWith('/oauth/token')) return { body: { access_token: 't', expires_in: 3600 } };
      return {
        body: {
          stamp_id: 'GW_SYNC',
          status: 'ACQUIRED',
          certificate: {
            stamp_certificate_number: 'KL/2026/SYNC/1',
            issued_at: 't1',
            issued_by: 'Dept',
            valid_until: 't2',
          },
          receipt: { receipt_id: 'R1' },
        },
      };
    });
    const result = await gateway.acquire({
      documentType: 'CONTRACT',
      stampValue: 500,
      payableState: 'KL',
      payeeReference: 'o@x.com',
      parties: [],
    });
    expect(result.status).toBe('acquired');
    expect(result.certificate?.certificateNumber).toBe('KL/2026/SYNC/1');
    expect(result.receipt?.receiptId).toBe('R1');
  });

  it('propagates auth and HTTP errors', async () => {
    const { gateway } = gatewayWith((url) => {
      if (url.endsWith('/oauth/token')) return { status: 401, body: { error: 'bad client' } };
      return { body: {} };
    });
    await expect(gateway.getStatus('GW_1')).rejects.toThrow(/authentication failed/);
  });
});
