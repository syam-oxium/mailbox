import { describe, it, expect } from 'vitest';
import { FakeClock } from '@email-platform/testkit';
import { createMailbox } from '@email-platform/mailbox';

/**
 * SYS-MBX-003 — compose suite: drafts/autosave, scheduled send, undo send, confidential mode.
 * SYS-ENG-003 — idempotent mail-path: releasing the outbox twice never double-sends.
 */
describe('Compose suite (SYS-MBX-003) + idempotent send (SYS-ENG-003)', () => {
  it('autosaves a draft and assigns it a stable id', async () => {
    const { service } = createMailbox();
    const draft = await service.saveDraft({ to: ['x@acme.com'], subject: 'Hi', body: 'there' });
    expect(draft.id).toBeTruthy();
    const again = await service.saveDraft({ id: draft.id, body: 'updated' });
    expect(again.id).toBe(draft.id);
  });

  it('holds an undo-send message and cancels it within the window', async () => {
    const clock = new FakeClock(new Date('2026-03-01T10:00:00Z'));
    const { service, outbound } = createMailbox({ clock });
    const draft = await service.saveDraft({ to: ['a@acme.com'], subject: 'Oops', body: 'wait' });
    const entry = await service.send(draft.id, { undoWindowSeconds: 30 });
    expect(entry.state).toBe('undo_hold');

    expect(await service.undoSend(entry.id)).toBe(true);
    clock.advance(60_000);
    await service.processOutbox();
    expect(outbound.sent).toHaveLength(0); // never sent
  });

  it('refuses to undo after the hold window elapses', async () => {
    const clock = new FakeClock(new Date('2026-03-01T10:00:00Z'));
    const { service } = createMailbox({ clock });
    const draft = await service.saveDraft({ to: ['a@acme.com'], subject: 'x', body: 'y' });
    const entry = await service.send(draft.id, { undoWindowSeconds: 15 });
    clock.advance(16_000);
    expect(await service.undoSend(entry.id)).toBe(false);
  });

  it('releases a scheduled send only once its time arrives, exactly once', async () => {
    const clock = new FakeClock(new Date('2026-03-01T10:00:00Z'));
    const { service, outbound } = createMailbox({ clock });
    const draft = await service.saveDraft({ to: ['a@acme.com'], subject: 'Later', body: 'soon' });
    const when = new Date('2026-03-01T11:00:00Z');
    const entry = await service.send(draft.id, { scheduledAt: when });
    expect(entry.state).toBe('scheduled');

    await service.processOutbox();
    expect(outbound.sent).toHaveLength(0); // not due yet

    clock.set(new Date('2026-03-01T11:00:01Z'));
    await service.processOutbox();
    expect(outbound.sent).toHaveLength(1);

    // Idempotency: re-running the worker must not double-send (SYS-ENG-003).
    await service.processOutbox();
    expect(outbound.sent).toHaveLength(1);
  });

  it('carries confidential-mode options through to the outbox entry', async () => {
    const { service } = createMailbox();
    const draft = await service.saveDraft({ to: ['a@acme.com'], subject: 'NDA', body: 'secret' });
    const entry = await service.send(draft.id, {
      confidential: { noForward: true, requirePasscode: true },
    });
    expect(entry.confidential).toEqual({ noForward: true, requirePasscode: true });
  });
});
