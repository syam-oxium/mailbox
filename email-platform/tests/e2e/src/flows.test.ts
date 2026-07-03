import { describe, it, expect } from 'vitest';
import { FakeClock } from '@email-platform/testkit';
import { createIdentityDirectory } from '@email-platform/identity-directory';
import { createMailbox } from '@email-platform/mailbox';
import { createInboundSecurity } from '@email-platform/inbound-security';

/**
 * Logic-level end-to-end flows that span multiple capability services, composed
 * the same way the apps compose them (Doc-1 §6 CAP-SEQ). These exercise the
 * cardinal user journeys without a browser.
 */

describe('e2e / genesis first-run (CAP-FND, UI-ADM-005)', () => {
  it('creates the root super-admin once and refuses to re-trigger', async () => {
    const identity = createIdentityDirectory();
    expect(await identity.service.genesisCompleted()).toBe(false);

    await identity.service.bootstrapGenesis({
      email: 'root@acme.com',
      displayName: 'Root Admin',
      phishingResistant2sv: true,
      recoveryContact: 'recovery@acme.com',
    });

    expect(await identity.service.genesisCompleted()).toBe(true);
    await expect(
      identity.service.bootstrapGenesis({
        email: 'second@acme.com',
        displayName: 'Imposter',
        phishingResistant2sv: true,
        recoveryContact: 'r@acme.com',
      }),
    ).rejects.toThrow();
  });
});

describe('e2e / send → receive (CAP-MBX + transport)', () => {
  it('composes, sends through the undo window, and the recipient threads it', async () => {
    const clock = new FakeClock(new Date('2026-02-01T09:00:00Z'));
    const sender = createMailbox({ owner: 'me@acme.com', clock });
    const recipient = createMailbox({ owner: 'ada@partner.com', clock });

    const draft = await sender.service.saveDraft({
      to: ['ada@partner.com'],
      subject: 'Project kickoff',
      body: 'Looking forward to working together.',
    });
    await sender.service.send(draft.id, { undoWindowSeconds: 30 });

    // Within the undo window nothing is released yet.
    expect(await sender.service.processOutbox()).toHaveLength(0);

    // After the window elapses, transport releases the message.
    clock.advance(31 * 1000);
    const released = await sender.service.processOutbox();
    expect(released).toHaveLength(1);
    expect(sender.outbound.sent).toHaveLength(1);

    // Deliver the captured outbound message into the recipient's mailbox.
    const envelope = sender.outbound.sent[0]!;
    await recipient.service.receive({
      from: envelope.from,
      to: envelope.to,
      subject: envelope.subject,
      body: envelope.body,
      messageIdHeader: 'kickoff@acme.com',
    });

    const inbox = await recipient.service.listFolder('Inbox');
    expect(inbox.some((t) => t.subject.includes('Project kickoff'))).toBe(true);

    // Sender keeps a copy in Sent.
    const sent = await sender.service.listFolder('Sent');
    expect(sent.some((t) => t.subject.includes('Project kickoff'))).toBe(true);
  });

  it('honors undo-send before the window closes', async () => {
    const clock = new FakeClock(new Date('2026-02-01T09:00:00Z'));
    const sender = createMailbox({ owner: 'me@acme.com', clock });
    const draft = await sender.service.saveDraft({
      to: ['oops@partner.com'],
      subject: 'Oops',
      body: 'Sent too soon',
    });
    const entry = await sender.service.send(draft.id, { undoWindowSeconds: 30 });
    expect(await sender.service.undoSend(entry.id)).toBe(true);

    clock.advance(31 * 1000);
    expect(await sender.service.processOutbox()).toHaveLength(0);
    expect(sender.outbound.sent).toHaveLength(0);
  });
});

describe('e2e / quarantine → release (CAP-INB)', () => {
  it('quarantines a spoofed message and a reviewer releases it', async () => {
    const inbound = createInboundSecurity({ roster: { reviewers: ['secops@acme.com'] } });
    const res = await inbound.service.process({
      id: 'spoof-1',
      from: 'ceo@look-alike.com',
      to: ['finance@acme.com'],
      subject: 'wire transfer request',
      body: 'please send the bitcoin wire transfer now act now',
      auth: { spf: 'fail', dkim: 'fail', dmarc: 'fail', arc: 'none' },
      attachments: [],
    });
    expect(res.disposition).toBe('quarantine');

    const pending = await inbound.service.listQuarantine();
    expect(pending).toHaveLength(1);

    const released = await inbound.service.releaseQuarantine(
      res.quarantineId!,
      'secops@acme.com',
      'reviewed: legitimate vendor',
    );
    expect(released.state).toBe('released');

    // The disposition is searchable afterwards (SYS-INB-006).
    const trace = await inbound.service.searchDispositions({ text: 'spoof-1' });
    expect(trace).toHaveLength(1);
  });
});
