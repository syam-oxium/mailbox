import { createHash, randomBytes, randomUUID } from 'node:crypto';
import type { StampRecord } from '../../domain/stamp';
import type {
  Clock,
  EStampGateway,
  GatewayAcquireRequest,
  GatewayAcquireResult,
  GatewayStatusResult,
  IdGenerator,
  StampBlobStore,
  StampRepo,
  StoredStampBlob,
} from '../../ports/outbound/repositories';

export class SystemClock implements Clock {
  now(): Date {
    return new Date();
  }
}

/** Collision-resistant ids for production (never SequentialIds for a durable store). */
export class RandomIds implements IdGenerator {
  next(prefix: string): string {
    return `${prefix}-${randomUUID()}`;
  }
}

/** Deterministic ids for tests. */
export class SequentialIds implements IdGenerator {
  private counters = new Map<string, number>();
  next(prefix: string): string {
    const n = (this.counters.get(prefix) ?? 0) + 1;
    this.counters.set(prefix, n);
    return `${prefix}-${n}`;
  }
}

export class InMemoryStampRepo implements StampRepo {
  private items = new Map<string, StampRecord>();
  async save(stamp: StampRecord): Promise<void> {
    this.items.set(stamp.id, stamp);
  }
  async get(id: string): Promise<StampRecord | null> {
    return this.items.get(id) ?? null;
  }
  async listByOwner(ownerId: string): Promise<StampRecord[]> {
    return [...this.items.values()].filter((s) => s.ownerId === ownerId);
  }
}

export class InMemoryStampBlobStore implements StampBlobStore {
  private blobs = new Map<string, StoredStampBlob>();
  async put(
    bytes: Uint8Array,
    meta: { contentType: string; filename: string },
  ): Promise<{ id: string; size: number; sha256: string }> {
    const id = `stampblob_${randomBytes(16).toString('base64url')}`;
    this.blobs.set(id, { bytes, contentType: meta.contentType, filename: meta.filename });
    return { id, size: bytes.byteLength, sha256: createHash('sha256').update(bytes).digest('hex') };
  }
  async get(id: string): Promise<StoredStampBlob | null> {
    return this.blobs.get(id) ?? null;
  }
  async delete(id: string): Promise<void> {
    this.blobs.delete(id);
  }
}

/**
 * Local issuer for demo/dev and whenever no provider env is configured: stamps are issued
 * immediately with a clearly-simulated certificate — the whole pipeline stays exercisable without
 * gateway credentials (same convention as the calendar connectors' dormant-until-env behaviour).
 */
export class SimulatedEStampGateway implements EStampGateway {
  readonly simulated = true;

  constructor(private readonly clock: Clock = new SystemClock()) {}

  async acquire(request: GatewayAcquireRequest): Promise<GatewayAcquireResult> {
    const now = this.clock.now();
    const validUntil = new Date(now.getTime() + 365 * 24 * 60 * 60 * 1000);
    const serial = randomBytes(4).toString('hex').toUpperCase();
    return {
      gatewayStampId: `SIM_${serial}`,
      status: 'acquired',
      certificate: {
        certificateNumber: `IN-EST/${request.payableState}/${now.getUTCFullYear()}/${serial}`,
        issuedBy: `e-Stamp (simulated) — ${request.payableState}`,
        issuedAt: now.toISOString(),
        validUntil: validUntil.toISOString(),
      },
      receipt: {
        receiptId: `SIMRCPT_${serial}`,
        receiptHash: `sha256:${createHash('sha256').update(serial).digest('hex')}`,
      },
    };
  }

  async getStatus(): Promise<GatewayStatusResult> {
    // Simulated stamps settle at acquire time; nothing is ever pending.
    return { status: 'acquired' };
  }
}
