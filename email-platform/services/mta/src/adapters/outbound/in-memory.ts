import {
  generateDkimKeyPair,
  signMessage,
  bodyHash,
  type DkimKeyPair,
} from '@email-platform/crypto';
import type { OutboundMessage } from '../../domain/outbound-message';
import type {
  Clock,
  DkimSigner,
  IdGenerator,
  QueueStore,
  RecipientOutcome,
  SendEnvelope,
  TransportPort,
} from '../../ports/outbound/ports';

export class InMemoryQueue implements QueueStore {
  private readonly byId = new Map<string, OutboundMessage>();
  async save(msg: OutboundMessage): Promise<void> {
    this.byId.set(msg.id, structuredClone(msg));
  }
  async get(id: string): Promise<OutboundMessage | null> {
    const m = this.byId.get(id);
    return m ? structuredClone(m) : null;
  }
  async due(nowMs: number): Promise<OutboundMessage[]> {
    return [...this.byId.values()]
      .filter((m) => m.state !== 'completed' && Date.parse(m.scheduledAt) <= nowMs)
      .map((m) => structuredClone(m));
  }
  async all(): Promise<OutboundMessage[]> {
    return [...this.byId.values()].map((m) => structuredClone(m));
  }
}

export type LoopbackRule = (address: string) => RecipientOutcome['outcome'];

/** Loopback next-hop: a deterministic stand-in for real SMTP delivery (Doc-1 ADR-0003). */
export class LoopbackTransport implements TransportPort {
  constructor(
    private readonly rule: LoopbackRule = () => 'delivered',
    public readonly delivered: SendEnvelope[] = [],
  ) {}

  async send(envelope: SendEnvelope): Promise<RecipientOutcome[]> {
    this.delivered.push(envelope);
    return envelope.to.map((address) => {
      const outcome = this.rule(address);
      return {
        address,
        outcome,
        code: outcome === 'delivered' ? 250 : outcome === 'deferred' ? 451 : 550,
        detail:
          outcome === 'delivered' ? 'OK' : outcome === 'deferred' ? 'try later' : 'no such user',
      };
    });
  }
}

export class CryptoDkimSigner implements DkimSigner {
  constructor(
    private readonly keyPair: DkimKeyPair = generateDkimKeyPair(2048),
    private readonly selector = 'default',
  ) {}
  sign(domain: string, headers: Record<string, string>, body: string): string {
    const bh = bodyHash(body);
    const tags = `v=1; a=rsa-sha256; c=relaxed/relaxed; d=${domain}; s=${this.selector}; bh=${bh}`;
    const b = signMessage(this.keyPair.privateKeyPem, `${tags};${JSON.stringify(headers)}`);
    return `${tags}; b=${b}`;
  }
}

export class SystemClock implements Clock {
  now(): Date {
    return new Date();
  }
}

export class SequentialIds implements IdGenerator {
  private n = 0;
  constructor(private readonly prefix = 'msg') {}
  next(): string {
    this.n += 1;
    return `${this.prefix}-${this.n}`;
  }
}
