import type { OutboundMessage } from '../../domain/outbound-message';

export interface Clock {
  now(): Date;
}

export interface IdGenerator {
  next(): string;
}

export interface SendEnvelope {
  from: string;
  to: string[];
  headers: Record<string, string>;
  body: string;
  dkimSignature?: string;
}

export interface RecipientOutcome {
  address: string;
  outcome: 'delivered' | 'deferred' | 'bounced';
  code?: number;
  detail?: string;
}

/** The next-hop transport. Loopback in dev; SMTP client or relay API in production. */
export interface TransportPort {
  send(envelope: SendEnvelope): Promise<RecipientOutcome[]>;
}

export interface QueueStore {
  save(msg: OutboundMessage): Promise<void>;
  get(id: string): Promise<OutboundMessage | null>;
  due(nowMs: number): Promise<OutboundMessage[]>;
  all(): Promise<OutboundMessage[]>;
}

/** Applies a DKIM-Signature to an outgoing message, returning the header value. */
export interface DkimSigner {
  sign(domain: string, headers: Record<string, string>, body: string): string;
}
