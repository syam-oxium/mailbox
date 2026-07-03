export type RecipientState = 'pending' | 'delivered' | 'deferred' | 'bounced';

export interface RecipientStatus {
  address: string;
  state: RecipientState;
  attempts: number;
  lastCode?: number;
  lastDetail?: string;
  nextAttemptAt?: string;
}

export type MessageState = 'queued' | 'in_progress' | 'completed';

export interface OutboundMessage {
  id: string;
  from: string;
  headers: Record<string, string>;
  body: string;
  /** DKIM-Signature header value applied at enqueue time. */
  dkimSignature?: string;
  recipients: RecipientStatus[];
  state: MessageState;
  createdAt: string;
  scheduledAt: string;
}

export function isComplete(msg: OutboundMessage): boolean {
  return msg.recipients.every((r) => r.state === 'delivered' || r.state === 'bounced');
}

export function pendingRecipients(msg: OutboundMessage, nowMs: number): RecipientStatus[] {
  return msg.recipients.filter(
    (r) =>
      (r.state === 'pending' || r.state === 'deferred') &&
      (!r.nextAttemptAt || Date.parse(r.nextAttemptAt) <= nowMs),
  );
}
