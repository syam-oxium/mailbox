import type { OutboundMessage } from './outbound-message';

/**
 * Build a Delivery Status Notification (RFC 3464-ish) for the bounced recipients of a message
 * (Doc-1 SYS-MTA-004). Returned as a simple header/body pair the MTA can re-inject as inbound.
 */
export interface Dsn {
  headers: Record<string, string>;
  body: string;
}

export function buildDsn(msg: OutboundMessage, postmaster: string): Dsn | null {
  const bounced = msg.recipients.filter((r) => r.state === 'bounced');
  if (bounced.length === 0) return null;

  const originalSubject = msg.headers.Subject ?? msg.headers.subject ?? '(no subject)';
  const lines = [
    'This is the mail delivery system.',
    '',
    'The following recipients could not be reached:',
    ...bounced.map((r) => `  <${r.address}>: ${r.lastCode ?? 550} ${r.lastDetail ?? 'failed'}`),
    '',
    `Original-Subject: ${originalSubject}`,
  ];

  return {
    headers: {
      From: postmaster,
      To: msg.from,
      Subject: `Undelivered Mail Returned to Sender`,
      'Auto-Submitted': 'auto-replied',
      'Content-Type': 'text/plain; charset=utf-8',
    },
    body: lines.join('\r\n'),
  };
}
