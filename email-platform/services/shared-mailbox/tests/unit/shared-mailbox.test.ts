import { describe, it, expect } from 'vitest';
import { FakeClock } from '@email-platform/testkit';
import { PermissionDeniedError } from '@email-platform/domain-core';
import { createSharedMailbox, SequentialIds } from '../../src/index';
import { parseMentions, canTransition } from '../../src/domain/conversation';

function setup() {
  const clock = new FakeClock(new Date('2026-06-01T09:00:00.000Z'));
  return { ...createSharedMailbox({ clock, ids: new SequentialIds() }), clock };
}

describe('shared-mailbox / membership + ACL (SYS-SMB-001/002)', () => {
  it('enforces role permissions', async () => {
    const { service } = setup();
    const mb = await service.create('Support', 'support@acme.com', 'manager1');
    await service.addMember('manager1', mb.id, 'viewer1', 'viewer');
    const convo = await service.openConversation(mb.id, 'Help');

    await expect(service.assign('viewer1', convo.id, 'viewer1')).rejects.toBeInstanceOf(
      PermissionDeniedError,
    );
    await expect(service.addMember('viewer1', mb.id, 'x', 'agent')).rejects.toBeInstanceOf(
      PermissionDeniedError,
    );
  });
});

describe('shared-mailbox / assignment + workflow (SYS-SMB-003/006)', () => {
  it('auto-assigns by lowest load and emits an assignment event', async () => {
    const { service, realtime } = setup();
    const mb = await service.create('Support', 'support@acme.com', 'm1');
    await service.addMember('m1', mb.id, 'a1', 'agent');
    await service.addMember('m1', mb.id, 'a2', 'agent');

    const c1 = await service.openConversation(mb.id, 'One');
    const c2 = await service.openConversation(mb.id, 'Two');
    const a1 = await service.autoAssign('m1', c1.id);
    const a2 = await service.autoAssign('m1', c2.id);

    expect(a1.assigneeUserId).not.toBe(a2.assigneeUserId); // load balanced
    expect(a1.state).toBe('assigned');
    expect(realtime.published.filter((p) => p.type === 'smb.assignment.changed')).toHaveLength(2);
  });

  it('guards illegal workflow transitions', async () => {
    expect(canTransition('open', 'closed')).toBe(true);
    expect(canTransition('closed', 'pending')).toBe(false);
    const { service } = setup();
    const mb = await service.create('S', 's@acme.com', 'm1');
    const c = await service.openConversation(mb.id, 'X');
    await service.transition('m1', c.id, 'closed');
    await expect(service.transition('m1', c.id, 'pending')).rejects.toBeTruthy();
  });
});

describe('shared-mailbox / notes + @mentions (SYS-SMB-004)', () => {
  it('captures mentions and sets first-response time', async () => {
    expect(parseMentions('cc @alice and @bob@acme.com here')).toEqual(['alice', 'bob@acme.com']);
    const { service } = setup();
    const mb = await service.create('S', 's@acme.com', 'm1');
    const c = await service.openConversation(mb.id, 'X');
    const updated = await service.addNote('m1', c.id, 'Looping in @lead');
    expect(updated.notes[0]!.mentions).toEqual(['lead']);
    expect(updated.firstResponseAt).toBeDefined();
  });
});

describe('shared-mailbox / presence + collision (SYS-SMB-005)', () => {
  it('detects a collision and replying collision and emits an event', async () => {
    const { service, realtime } = setup();
    const mb = await service.create('S', 's@acme.com', 'm1');
    await service.addMember('m1', mb.id, 'a1', 'agent');
    const c = await service.openConversation(mb.id, 'X');

    expect(await service.startActivity('m1', c.id, 'replying')).toBe(false);
    expect(await service.startActivity('a1', c.id, 'replying')).toBe(true);
    expect(await service.replyingCollision(c.id)).toBe(true);
    expect(realtime.published.some((p) => p.type === 'smb.collision.detected')).toBe(true);

    await service.stopActivity('a1', c.id);
    expect(await service.replyingCollision(c.id)).toBe(false);
  });
});

describe('shared-mailbox / SLA (SYS-SMB-007)', () => {
  it('flags first-response and resolution breaches', async () => {
    const { service, clock } = setup();
    const mb = await service.create('S', 's@acme.com', 'm1');
    const c = await service.openConversation(mb.id, 'X');
    clock.advance(2 * 60 * 60 * 1000); // +2h
    const sla = await service.sla(c.id, { firstResponseMinutes: 30, resolutionMinutes: 60 });
    expect(sla.firstResponseBreached).toBe(true);
    expect(sla.resolutionBreached).toBe(true);
  });
});
