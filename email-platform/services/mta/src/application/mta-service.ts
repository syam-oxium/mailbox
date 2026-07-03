import { EmailAddress } from '@email-platform/domain-core';
import type { OutboundMessage, RecipientStatus } from '../domain/outbound-message';
import { isComplete, pendingRecipients } from '../domain/outbound-message';
import { nextAttemptDelaySeconds } from '../domain/retry';
import { buildDsn } from '../domain/dsn';
import type {
  Clock,
  DkimSigner,
  IdGenerator,
  QueueStore,
  TransportPort,
} from '../ports/outbound/ports';

export interface EnqueueRequest {
  from: string;
  to: string[];
  headers: Record<string, string>;
  body: string;
  scheduledAt?: Date;
}

export interface DeliveryReport {
  messageId: string;
  recipient: string;
  outcome: 'delivered' | 'deferred' | 'bounced';
  code?: number;
  detail?: string;
}

export interface MtaDeps {
  queue: QueueStore;
  transport: TransportPort;
  clock: Clock;
  ids: IdGenerator;
  signer: DkimSigner;
  postmaster: string;
  /** When a recipient is permanently bounced, the generated DSN is handed back here. */
  onDsn?: (dsn: { headers: Record<string, string>; body: string }) => Promise<void> | void;
}

export class MtaService {
  constructor(private readonly deps: MtaDeps) {}

  /** Queue a message for delivery, signing it with DKIM (Doc-1 SYS-MTA-001/002). */
  async enqueue(req: EnqueueRequest): Promise<OutboundMessage> {
    const fromAddr = EmailAddress.parse(req.from);
    if (!fromAddr.ok) throw fromAddr.error;
    for (const r of req.to) {
      const parsed = EmailAddress.parse(r);
      if (!parsed.ok) throw parsed.error;
    }

    const now = this.deps.clock.now();
    const dkim = this.deps.signer.sign(fromAddr.value.domain.value, req.headers, req.body);
    const msg: OutboundMessage = {
      id: this.deps.ids.next(),
      from: req.from,
      headers: req.headers,
      body: req.body,
      dkimSignature: dkim,
      recipients: req.to.map<RecipientStatus>((address) => ({
        address,
        state: 'pending',
        attempts: 0,
      })),
      state: 'queued',
      createdAt: now.toISOString(),
      scheduledAt: (req.scheduledAt ?? now).toISOString(),
    };
    await this.deps.queue.save(msg);
    return msg;
  }

  /** Attempt all due deliveries, applying retry/backoff and emitting DSNs for bounces. */
  async processDue(): Promise<DeliveryReport[]> {
    const nowMs = this.deps.clock.now().getTime();
    const due = await this.deps.queue.due(nowMs);
    const reports: DeliveryReport[] = [];

    for (const msg of due) {
      const targets = pendingRecipients(msg, nowMs);
      if (targets.length === 0) continue;
      msg.state = 'in_progress';

      const outcomes = await this.deps.transport.send({
        from: msg.from,
        to: targets.map((t) => t.address),
        headers: msg.headers,
        body: msg.body,
        dkimSignature: msg.dkimSignature,
      });

      for (const rcpt of targets) {
        const outcome = outcomes.find((o) => o.address === rcpt.address);
        rcpt.attempts += 1;
        if (!outcome || outcome.outcome === 'delivered') {
          rcpt.state = 'delivered';
        } else if (outcome.outcome === 'bounced') {
          rcpt.state = 'bounced';
          rcpt.lastCode = outcome.code;
          rcpt.lastDetail = outcome.detail;
        } else {
          const delay = nextAttemptDelaySeconds(rcpt.attempts);
          if (delay === null) {
            rcpt.state = 'bounced';
            rcpt.lastCode = outcome.code ?? 550;
            rcpt.lastDetail = outcome.detail ?? 'too many attempts';
          } else {
            rcpt.state = 'deferred';
            rcpt.lastCode = outcome.code;
            rcpt.lastDetail = outcome.detail;
            rcpt.nextAttemptAt = new Date(nowMs + delay * 1000).toISOString();
          }
        }
        reports.push({
          messageId: msg.id,
          recipient: rcpt.address,
          outcome:
            rcpt.state === 'delivered'
              ? 'delivered'
              : rcpt.state === 'bounced'
                ? 'bounced'
                : 'deferred',
          code: rcpt.lastCode,
          detail: rcpt.lastDetail,
        });
      }

      if (isComplete(msg)) {
        msg.state = 'completed';
        const dsn = buildDsn(msg, this.deps.postmaster);
        if (dsn && this.deps.onDsn) await this.deps.onDsn(dsn);
      } else {
        msg.state = 'queued';
      }
      await this.deps.queue.save(msg);
    }
    return reports;
  }
}
