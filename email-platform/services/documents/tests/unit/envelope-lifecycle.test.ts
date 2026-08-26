import { describe, expect, it } from 'vitest';
import {
  CapturingNotifier,
  createDocuments,
  isExpired,
  reminderDue,
  SequentialIds,
  type Clock,
  type DocumentActor,
} from '../../src/index';

const DAY = 24 * 60 * 60 * 1000;

class TickingClock implements Clock {
  private t = new Date('2026-08-27T10:00:00.000Z');
  now(): Date {
    return this.t;
  }
  advance(ms: number): void {
    this.t = new Date(this.t.getTime() + ms);
  }
}

class TestTokens {
  private n = 0;
  mint(): string {
    this.n += 1;
    return `token-${this.n}`;
  }
}

const OWNER: DocumentActor = { email: 'owner@acme.com' };
const PDF = {
  filename: 'contract.pdf',
  contentType: 'application/pdf',
  bytes: new TextEncoder().encode('%PDF-1.4\n%test-fixture'),
};

function setup() {
  const notifier = new CapturingNotifier();
  const clock = new TickingClock();
  const { service } = createDocuments({
    notifier,
    clock,
    ids: new SequentialIds(),
    tokens: new TestTokens(),
  });
  return { service, notifier, clock };
}

describe('envelope expiration', () => {
  it('stamps expiresAt and refuses signing once lapsed', async () => {
    const { service, clock } = setup();
    const doc = await service.createDocument(OWNER, 'MSA', PDF);
    const request = await service.createSignatureRequest(OWNER, doc.id, {
      signers: [{ email: 'a@x.com' }],
      linkBase: 'https://mail.example',
      expiresInDays: 2,
    });
    expect(request.expiresAt).toBe('2026-08-29T10:00:00.000Z');
    expect(isExpired(request, clock.now().toISOString())).toBe(false);

    clock.advance(3 * DAY);
    await expect(
      service.signByToken(request.signers[0]!.token, { typedName: 'A' }),
    ).rejects.toThrow(/expired/);
    // The record itself is intact — nothing was destroyed by the lapse.
    const detail = await service.getDocument(OWNER, doc.id);
    expect(detail.requests[0]!.status).toBe('pending');
  });

  it('rejects out-of-range expiration and reminder settings', async () => {
    const { service } = setup();
    const doc = await service.createDocument(OWNER, 'MSA', PDF);
    const base = { signers: [{ email: 'a@x.com' }], linkBase: 'https://mail.example' };
    await expect(
      service.createSignatureRequest(OWNER, doc.id, { ...base, expiresInDays: 0 }),
    ).rejects.toThrow(/1\.\.365/);
    await expect(
      service.createSignatureRequest(OWNER, doc.id, {
        ...base,
        reminders: { firstAfterDays: 0 },
      }),
    ).rejects.toThrow(/1\.\.60/);
    await expect(
      service.createSignatureRequest(OWNER, doc.id, {
        ...base,
        reminders: { firstAfterDays: 3, repeatEveryDays: 99 },
      }),
    ).rejects.toThrow(/1\.\.60/);
  });
});

describe('auto reminders', () => {
  it('nudges the active signer when due, idempotently, until settled', async () => {
    const { service, notifier, clock } = setup();
    const doc = await service.createDocument(OWNER, 'MSA', PDF);
    const request = await service.createSignatureRequest(OWNER, doc.id, {
      signers: [{ email: 'a@x.com' }, { email: 'b@x.com' }],
      linkBase: 'https://mail.example',
      reminders: { firstAfterDays: 2, repeatEveryDays: 3 },
    });
    const invites = notifier.sent.length;

    // Not due yet.
    expect((await service.runReminderPass()).sent).toBe(0);

    clock.advance(2 * DAY + 1000);
    expect((await service.runReminderPass()).sent).toBe(1);
    const reminder = notifier.sent[notifier.sent.length - 1]!;
    expect(reminder.to).toEqual(['a@x.com']);
    expect(reminder.subject).toContain('Reminder');
    expect(reminder.html).toContain('/sign/token-1');

    // Same instant: nothing more (lastReminderAt gates it).
    expect((await service.runReminderPass()).sent).toBe(0);

    // Repeat cadence.
    clock.advance(3 * DAY + 1000);
    expect((await service.runReminderPass()).sent).toBe(1);
    expect(notifier.sent.length).toBe(invites + 2);

    // First signer signs → the pass targets the NEXT signer when due again.
    await service.signByToken(request.signers[0]!.token, { typedName: 'A' });
    clock.advance(3 * DAY + 1000);
    expect((await service.runReminderPass()).sent).toBe(1);
    expect(notifier.sent[notifier.sent.length - 1]!.to).toEqual(['b@x.com']);
  });

  it('never reminds settled or expired envelopes', async () => {
    const { service, clock } = setup();
    const doc = await service.createDocument(OWNER, 'MSA', PDF);
    const request = await service.createSignatureRequest(OWNER, doc.id, {
      signers: [{ email: 'a@x.com' }],
      linkBase: 'https://mail.example',
      reminders: { firstAfterDays: 1 },
      expiresInDays: 2,
    });
    // Expired before the reminder pass ran → suppressed.
    clock.advance(3 * DAY);
    expect(reminderDue(request, clock.now().toISOString())).toBe(false);
    expect((await service.runReminderPass()).sent).toBe(0);
  });

  it('envelopes without reminder settings are untouched', async () => {
    const { service, clock } = setup();
    const doc = await service.createDocument(OWNER, 'MSA', PDF);
    await service.createSignatureRequest(OWNER, doc.id, {
      signers: [{ email: 'a@x.com' }],
      linkBase: 'https://mail.example',
    });
    clock.advance(30 * DAY);
    expect((await service.runReminderPass()).sent).toBe(0);
  });
});
