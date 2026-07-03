import { describe, it, expect } from 'vitest';
import { SendLimiter, DEFAULT_SEND_LIMITS, type SendAttempt } from '../../src/index';

const base = (over: Partial<SendAttempt> = {}): SendAttempt => ({
  mailboxId: 'u1',
  channel: 'webmail',
  totalRecipients: 1,
  externalRecipients: 0,
  at: 0,
  ...over,
});

describe('SendLimiter (SYS-NFR-001 per-user send limits)', () => {
  it('rejects messages exceeding recipients-per-message cap', () => {
    const l = new SendLimiter();
    const d = l.check(base({ totalRecipients: DEFAULT_SEND_LIMITS.recipientsPerMessageMax + 1 }));
    expect(d.allowed).toBe(false);
    expect(d.reason).toMatch(/recipients/i);
  });

  it('enforces the rolling 24h per-mailbox cap and prunes the window', () => {
    const l = new SendLimiter({ ...DEFAULT_SEND_LIMITS, rolling24hMax: 10 });
    for (let i = 0; i < 10; i++)
      expect(l.consume(base({ totalRecipients: 1, at: i })).allowed).toBe(true);
    expect(l.consume(base({ totalRecipients: 1, at: 11 })).allowed).toBe(false);
    // After 24h the window slides and capacity returns.
    const dayLater = 24 * 60 * 60 * 1000 + 1;
    expect(l.consume(base({ totalRecipients: 1, at: dayLater })).allowed).toBe(true);
  });

  it('charges aliases / delegated / vacation sends to the owning mailbox', () => {
    const l = new SendLimiter({ ...DEFAULT_SEND_LIMITS, rolling24hMax: 2 });
    expect(l.consume(base({ mailboxId: 'owner', channel: 'smtp', at: 0 })).allowed).toBe(true);
    expect(l.consume(base({ mailboxId: 'owner', channel: 'api', at: 1 })).allowed).toBe(true);
    expect(l.consume(base({ mailboxId: 'owner', channel: 'webmail', at: 2 })).allowed).toBe(false);
  });

  it('enforces external-recipient cap independently', () => {
    const l = new SendLimiter({ ...DEFAULT_SEND_LIMITS, externalRecipientsPer24hMax: 5 });
    expect(l.consume(base({ totalRecipients: 5, externalRecipients: 5, at: 0 })).allowed).toBe(
      true,
    );
    const d = l.consume(base({ totalRecipients: 1, externalRecipients: 1, at: 1 }));
    expect(d.allowed).toBe(false);
    expect(d.reason).toMatch(/external/i);
  });

  it('reports remaining capacity', () => {
    const l = new SendLimiter({ ...DEFAULT_SEND_LIMITS, rolling24hMax: 100 });
    l.consume(base({ totalRecipients: 30, at: 0 }));
    expect(l.remaining('u1', 1)).toBe(70);
  });
});

describe('SendLimiter bulk relay cap (SYS-NFR-002)', () => {
  it('counts bulk sends against a separate cap, not the per-mailbox cap', () => {
    const l = new SendLimiter({ ...DEFAULT_SEND_LIMITS, rolling24hMax: 1 }, { bulkPer24hMax: 100 });
    // Bulk send of 100 recipients allowed despite tiny per-mailbox cap.
    expect(l.consume(base({ bulk: true, totalRecipients: 100, at: 0 })).allowed).toBe(true);
    // Per-mailbox capacity is untouched by the bulk send.
    expect(l.remaining('u1', 1)).toBe(1);
    // Next bulk send over the bulk cap is rejected.
    expect(l.consume(base({ bulk: true, totalRecipients: 1, at: 1 })).allowed).toBe(false);
  });
});
