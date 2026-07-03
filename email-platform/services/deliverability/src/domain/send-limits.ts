/**
 * Sending-capacity enforcement (Doc-1 SYS-NFR-001 per-user send limits, SYS-NFR-002 bulk relay cap).
 *
 * Real enforcement (not just documented defaults): a rolling-24h window per mailbox plus
 * recipients-per-message, external-recipient, and per-channel caps. Aliases, delegated sends, and
 * the vacation responder all count toward the *owning* mailbox's limit. Bulk/app relay has its own
 * separate cap counted independently. Defaults are sane; an org tunes them per deployment.
 */

export type SendChannel = 'webmail' | 'api' | 'smtp';

export interface SendLimits {
  rolling24hMax: number;
  recipientsPerMessageMax: number;
  externalRecipientsPer24hMax: number;
  perChannelPer24hMax: Record<SendChannel, number>;
}

export interface BulkLimits {
  bulkPer24hMax: number;
}

export const DEFAULT_SEND_LIMITS: SendLimits = {
  rolling24hMax: 2000,
  recipientsPerMessageMax: 500,
  externalRecipientsPer24hMax: 3000,
  perChannelPer24hMax: { webmail: 2000, api: 5000, smtp: 2000 },
};

export const DEFAULT_BULK_LIMITS: BulkLimits = { bulkPer24hMax: 50000 };

export interface SendAttempt {
  /** The mailbox the send is charged to (alias/delegate/vacation → the owning mailbox). */
  mailboxId: string;
  channel: SendChannel;
  totalRecipients: number;
  externalRecipients: number;
  at: number;
  /** Bulk/app relay send — charged to the separate bulk cap, not the per-mailbox cap. */
  bulk?: boolean;
}

export interface LimitDecision {
  allowed: boolean;
  reason?: string;
}

interface Charge {
  at: number;
  recipients: number;
  external: number;
  channel: SendChannel;
}

const DAY_MS = 24 * 60 * 60 * 1000;

export class SendLimiter {
  private perMailbox = new Map<string, Charge[]>();
  private bulk: { at: number; recipients: number }[] = [];

  constructor(
    private limits: SendLimits = DEFAULT_SEND_LIMITS,
    private bulkLimits: BulkLimits = DEFAULT_BULK_LIMITS,
  ) {}

  private prune(list: { at: number }[], now: number): void {
    while (list.length > 0 && now - list[0]!.at >= DAY_MS) list.shift();
  }

  private sum<T>(list: T[], pick: (t: T) => number): number {
    return list.reduce((acc, t) => acc + pick(t), 0);
  }

  check(attempt: SendAttempt): LimitDecision {
    if (attempt.totalRecipients > this.limits.recipientsPerMessageMax) {
      return {
        allowed: false,
        reason: `Message has ${attempt.totalRecipients} recipients; max is ${this.limits.recipientsPerMessageMax}.`,
      };
    }

    if (attempt.bulk) {
      this.prune(this.bulk, attempt.at);
      const used = this.sum(this.bulk, (b) => b.recipients);
      if (used + attempt.totalRecipients > this.bulkLimits.bulkPer24hMax) {
        return { allowed: false, reason: 'Bulk/app relay 24h cap exceeded.' };
      }
      return { allowed: true };
    }

    const charges = this.perMailbox.get(attempt.mailboxId) ?? [];
    this.prune(charges, attempt.at);

    const sent24h = this.sum(charges, (c) => c.recipients);
    if (sent24h + attempt.totalRecipients > this.limits.rolling24hMax) {
      return { allowed: false, reason: 'Per-mailbox rolling 24h send limit exceeded.' };
    }

    const external24h = this.sum(charges, (c) => c.external);
    if (external24h + attempt.externalRecipients > this.limits.externalRecipientsPer24hMax) {
      return { allowed: false, reason: 'External-recipient 24h cap exceeded.' };
    }

    const channel24h = this.sum(
      charges.filter((c) => c.channel === attempt.channel),
      (c) => c.recipients,
    );
    if (channel24h + attempt.totalRecipients > this.limits.perChannelPer24hMax[attempt.channel]) {
      return { allowed: false, reason: `Per-channel (${attempt.channel}) 24h cap exceeded.` };
    }

    return { allowed: true };
  }

  /** Atomically check and, if allowed, record the charge. */
  consume(attempt: SendAttempt): LimitDecision {
    const decision = this.check(attempt);
    if (!decision.allowed) return decision;
    if (attempt.bulk) {
      this.bulk.push({ at: attempt.at, recipients: attempt.totalRecipients });
    } else {
      const charges = this.perMailbox.get(attempt.mailboxId) ?? [];
      charges.push({
        at: attempt.at,
        recipients: attempt.totalRecipients,
        external: attempt.externalRecipients,
        channel: attempt.channel,
      });
      this.perMailbox.set(attempt.mailboxId, charges);
    }
    return decision;
  }

  remaining(mailboxId: string, now: number): number {
    const charges = this.perMailbox.get(mailboxId) ?? [];
    this.prune(charges, now);
    return Math.max(0, this.limits.rolling24hMax - this.sum(charges, (c) => c.recipients));
  }
}
