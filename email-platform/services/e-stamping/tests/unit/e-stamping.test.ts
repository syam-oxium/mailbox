import { describe, expect, it } from 'vitest';
import {
  calculateStampDuty,
  createEStamping,
  markAcquired,
  markFailed,
  SequentialIds,
  type Actor,
  type Clock,
  type EStampGateway,
  type GatewayStatusResult,
  type StampRecord,
} from '../../src/index';

class FixedClock implements Clock {
  private t = new Date('2026-07-14T10:00:00.000Z');
  now(): Date {
    return this.t;
  }
}

const OWNER: Actor = { email: 'Owner@acme.com' };
const OTHER: Actor = { email: 'other@else.com' };
const ADMIN: Actor = { email: 'admin@acme.com', canManageAll: true };

const PDF_BYTES = new TextEncoder().encode('%PDF-1.4\n%estamp-fixture');

function setup(gateway?: EStampGateway) {
  const { service } = createEStamping({
    clock: new FixedClock(),
    ids: new SequentialIds(),
    ...(gateway ? { gateway } : {}),
  });
  return service;
}

describe('stamp duty slabs (SYS-EST-002)', () => {
  it('applies the Kerala contract slab boundaries from the reference doc', () => {
    expect(calculateStampDuty('CONTRACT', 0, 'KL')).toBe(100);
    expect(calculateStampDuty('CONTRACT', 50_000, 'KL')).toBe(100);
    expect(calculateStampDuty('CONTRACT', 50_001, 'KL')).toBe(200);
    expect(calculateStampDuty('CONTRACT', 100_001, 'KL')).toBe(500);
    expect(calculateStampDuty('CONTRACT', 500_001, 'KL')).toBe(1_000);
    expect(calculateStampDuty('CONTRACT', 1_000_001, 'KL')).toBe(5_000);
    expect(calculateStampDuty('CONTRACT', 5_000_001, 'KL')).toBe(10_000);
    expect(calculateStampDuty('CONTRACT', 999_999_999, 'KL')).toBe(10_000);
  });

  it('falls back to the default table for other states and flat duty for affidavits', () => {
    expect(calculateStampDuty('AGREEMENT', 60_000, 'MH')).toBe(200);
    expect(calculateStampDuty('AFFIDAVIT', 9_999_999, 'KL')).toBe(200);
  });

  it('rejects negative transaction values', () => {
    expect(() => calculateStampDuty('CONTRACT', -1, 'KL')).toThrow(/non-negative/);
  });
});

describe('stamp value validation', () => {
  it('rejects sub-paisa values that would round to zero', async () => {
    const service = setup();
    await expect(
      service.acquireStamp(OWNER, {
        documentType: 'CONTRACT',
        payableState: 'KL',
        stampValue: 0.004,
        parties: [],
      }),
    ).rejects.toThrow(/positive amount/);
  });
});

describe('acquire via simulated gateway (SYS-EST-003)', () => {
  it('issues immediately with a certificate and normalizes inputs', async () => {
    const service = setup();
    expect(service.simulated).toBe(true);
    const stamp = await service.acquireStamp(OWNER, {
      documentType: 'agreement',
      payableState: 'kl',
      transactionValue: 250_000,
      parties: [' Acme Inc ', 'Globex Corporation', ''],
      subject: 'Service agreement',
    });
    expect(stamp.status).toBe('acquired');
    expect(stamp.provider).toBe('simulated');
    expect(stamp.documentType).toBe('AGREEMENT');
    expect(stamp.payableState).toBe('KL');
    expect(stamp.stampValue).toBe(500); // duty from the 1L-5L slab
    expect(stamp.parties).toEqual(['Acme Inc', 'Globex Corporation']);
    expect(stamp.ownerId).toBe('owner@acme.com');
    expect(stamp.certificate?.certificateNumber).toMatch(/^IN-EST\/KL\/\d{4}\//);
    expect(stamp.certificate?.issuedBy).toContain('simulated');
  });

  it('accepts an explicit stamp value and requires one when no transaction value', async () => {
    const service = setup();
    const stamp = await service.acquireStamp(OWNER, {
      documentType: 'CONTRACT',
      payableState: 'KL',
      stampValue: 750,
      parties: ['A', 'B'],
    });
    expect(stamp.stampValue).toBe(750);
    await expect(
      service.acquireStamp(OWNER, { documentType: 'CONTRACT', payableState: 'KL', parties: [] }),
    ).rejects.toThrow(/positive amount/);
  });

  it('rejects bad states, types and party overflows', async () => {
    const service = setup();
    await expect(
      service.acquireStamp(OWNER, {
        documentType: 'CONTRACT',
        payableState: 'Kerala',
        stampValue: 100,
        parties: [],
      }),
    ).rejects.toThrow(/two-letter/);
    await expect(
      service.acquireStamp(OWNER, {
        documentType: 'TREATY',
        payableState: 'KL',
        stampValue: 100,
        parties: [],
      }),
    ).rejects.toThrow(/unknown document type/);
    await expect(
      service.acquireStamp(OWNER, {
        documentType: 'CONTRACT',
        payableState: 'KL',
        stampValue: 100,
        parties: Array.from({ length: 11 }, (_, i) => `P${i}`),
      }),
    ).rejects.toThrow(/at most 10/);
  });
});

describe('pending gateway acquisitions settle via refresh', () => {
  class PendingThenAcquiredGateway implements EStampGateway {
    readonly simulated = false;
    polls = 0;
    async acquire() {
      return {
        gatewayStampId: 'GW_1',
        status: 'pending' as const,
        paymentUrl: 'https://pay.example/1',
      };
    }
    async getStatus(): Promise<GatewayStatusResult> {
      this.polls += 1;
      if (this.polls < 2) return { status: 'pending' };
      return {
        status: 'acquired',
        certificate: {
          certificateNumber: 'KL/2026/001/12345',
          issuedBy: 'Department of Registration, Kerala',
          issuedAt: '2026-07-14T10:00:00.000Z',
          validUntil: '2027-07-14T10:00:00.000Z',
        },
        receipt: { receiptId: 'RCPT_1' },
      };
    }
  }

  it('stays pending, then acquires with the provider certificate', async () => {
    const gateway = new PendingThenAcquiredGateway();
    const service = setup(gateway);
    const stamp = await service.acquireStamp(OWNER, {
      documentType: 'CONTRACT',
      payableState: 'KL',
      stampValue: 500,
      parties: ['A', 'B'],
    });
    expect(stamp.status).toBe('pending');
    expect(stamp.provider).toBe('gateway');
    expect(stamp.paymentUrl).toBe('https://pay.example/1');

    const still = await service.refreshStamp(OWNER, stamp.id);
    expect(still.status).toBe('pending');
    const settled = await service.refreshStamp(OWNER, stamp.id);
    expect(settled.status).toBe('acquired');
    expect(settled.certificate?.certificateNumber).toBe('KL/2026/001/12345');
    // refresh of an acquired stamp is a no-op (no further polls)
    const before = gateway.polls;
    await service.refreshStamp(OWNER, stamp.id);
    expect(gateway.polls).toBe(before);
  });

  it('records failure reasons and an issued stamp never regresses', () => {
    const base: StampRecord = {
      id: 's1',
      ownerId: 'o@x.com',
      documentType: 'CONTRACT',
      stampValue: 100,
      currency: 'INR',
      payableState: 'KL',
      parties: [],
      status: 'pending',
      provider: 'gateway',
      createdAt: 't',
      updatedAt: 't',
    };
    const failed = markFailed(base, 'payment timeout', 't2');
    expect(failed.status).toBe('failed');
    expect(failed.failureReason).toBe('payment timeout');
    const acquired = markAcquired(
      base,
      { certificateNumber: 'N', issuedBy: 'X', issuedAt: 't', validUntil: 't' },
      undefined,
      't2',
    );
    expect(markFailed(acquired, 'late failure', 't3').status).toBe('acquired');
  });
});

describe('uploaded e-stamp certificates (SYS-EST-004)', () => {
  it('stores the PDF and issues an acquired uploaded stamp', async () => {
    const service = setup();
    const stamp = await service.attachUploadedStamp(OWNER, {
      documentType: 'AGREEMENT',
      payableState: 'KL',
      stampValue: 500,
      parties: ['A', 'B'],
      certificateNumber: 'KL/2026/UPL/777',
      bytes: PDF_BYTES,
      contentType: 'application/pdf',
      filename: 'estamp.pdf',
    });
    expect(stamp.status).toBe('acquired');
    expect(stamp.provider).toBe('uploaded');
    expect(stamp.uploadedDocBlobId).toBeTruthy();
    const blob = await service.getUploadedStampDoc(OWNER, stamp.id);
    expect(blob.contentType).toBe('application/pdf');
    expect([...blob.bytes.slice(0, 5)]).toEqual([...PDF_BYTES.slice(0, 5)]);
  });

  it('rejects non-PDF bytes, empty files and missing certificate numbers', async () => {
    const service = setup();
    const base = {
      documentType: 'AGREEMENT',
      payableState: 'KL',
      stampValue: 500,
      parties: [],
      certificateNumber: 'N1',
      contentType: 'application/pdf',
      filename: 'estamp.pdf',
    };
    await expect(
      service.attachUploadedStamp(OWNER, { ...base, bytes: new TextEncoder().encode('hello') }),
    ).rejects.toThrow(/must be a PDF/);
    await expect(
      service.attachUploadedStamp(OWNER, { ...base, bytes: new Uint8Array(0) }),
    ).rejects.toThrow(/empty/);
    await expect(
      service.attachUploadedStamp(OWNER, { ...base, certificateNumber: '  ', bytes: PDF_BYTES }),
    ).rejects.toThrow(/certificate number/);
  });
});

describe('owner scoping', () => {
  it('hides stamps from other users but honours the admin override', async () => {
    const service = setup();
    const stamp = await service.acquireStamp(OWNER, {
      documentType: 'CONTRACT',
      payableState: 'KL',
      stampValue: 100,
      parties: [],
    });
    await expect(service.getStamp(OTHER, stamp.id)).rejects.toThrow(/not found/);
    expect((await service.listStamps(OTHER)).length).toBe(0);
    expect((await service.getStamp(ADMIN, stamp.id)).id).toBe(stamp.id);
    expect((await service.listStamps(OWNER)).map((s) => s.id)).toEqual([stamp.id]);
  });
});
