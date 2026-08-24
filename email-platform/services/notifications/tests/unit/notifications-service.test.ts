import { describe, it, expect, beforeEach } from 'vitest';
import { createNotifications, SequentialIds } from '../../src/index';
import type { NotificationEvent } from '../../src/domain/events';
import type { NotificationsService } from '../../src/application/notifications-service';

const FIXED = new Date('2026-08-24T10:00:00.000Z');
/** A login that began before the answers below, and one that began after them. */
const THIS_LOGIN = new Date('2026-08-24T09:00:00.000Z').getTime();
const NEXT_LOGIN = new Date('2026-08-24T11:00:00.000Z').getTime();

let service: NotificationsService;
beforeEach(() => {
  service = createNotifications({
    clock: { now: () => FIXED },
    ids: new SequentialIds(),
  }).service;
});

const huddle = (recipients: string[]) => ({
  kind: 'huddle.started' as const,
  recipients,
  title: '#general',
  body: 'Sam started a huddle',
  href: '/mail/chats?c=conv-1&huddle=1',
  tag: 'huddle:conv-1',
});

describe('publish / fan-out', () => {
  it('stamps id + ts, normalizes and de-duplicates recipients', () => {
    const event = service.publish(huddle(['A@acme.com', 'a@acme.com', ' b@acme.com ']));
    expect(event).not.toBeNull();
    expect(event!.id).toBe('ntf-1');
    expect(event!.ts).toBe(FIXED.toISOString());
    expect(event!.recipients).toEqual(['a@acme.com', 'b@acme.com']);
  });

  it('drops an event addressed to nobody instead of publishing it', () => {
    const seen: NotificationEvent[] = [];
    service.subscribeFor('a@acme.com', (e) => seen.push(e));
    expect(service.publish(huddle([]))).toBeNull();
    expect(seen).toHaveLength(0);
  });

  it('delivers only to addressed recipients', async () => {
    const mine: NotificationEvent[] = [];
    const theirs: NotificationEvent[] = [];
    service.subscribeFor('a@acme.com', (e) => mine.push(e));
    service.subscribeFor('c@acme.com', (e) => theirs.push(e));

    service.publish(huddle(['a@acme.com', 'b@acme.com']));
    await new Promise((r) => setTimeout(r, 0));

    expect(mine.map((e) => e.title)).toEqual(['#general']);
    expect(theirs).toHaveLength(0); // never addressed — must not leak
  });

  it('click target (href) survives fan-out so the notification can join the call', async () => {
    const seen: NotificationEvent[] = [];
    service.subscribeFor('a@acme.com', (e) => seen.push(e));
    service.publish(huddle(['a@acme.com']));
    await new Promise((r) => setTimeout(r, 0));
    expect(seen[0]?.href).toBe('/mail/chats?c=conv-1&huddle=1');
    expect(seen[0]?.tag).toBe('huddle:conv-1'); // collapses repeats for the same huddle
  });

  it('unsubscribing stops delivery', async () => {
    const seen: NotificationEvent[] = [];
    const off = service.subscribeFor('a@acme.com', (e) => seen.push(e));
    off();
    service.publish(huddle(['a@acme.com']));
    await new Promise((r) => setTimeout(r, 0));
    expect(seen).toHaveLength(0);
  });

  it('one throwing subscriber does not stop the others', async () => {
    const good: NotificationEvent[] = [];
    service.subscribeFor('a@acme.com', () => {
      throw new Error('boom');
    });
    service.subscribeFor('a@acme.com', (e) => good.push(e));
    service.publish(huddle(['a@acme.com']));
    await new Promise((r) => setTimeout(r, 0));
    expect(good).toHaveLength(1);
  });
});

describe('preferences gate the fan-out', () => {
  it('a category switched off silences that kind without reconnecting', async () => {
    const seen: NotificationEvent[] = [];
    service.subscribeFor('a@acme.com', (e) => seen.push(e));

    service.publish(huddle(['a@acme.com']));
    await new Promise((r) => setTimeout(r, 0));
    expect(seen).toHaveLength(1);

    await service.setCategories('a@acme.com', { huddle: false });
    service.publish(huddle(['a@acme.com']));
    await new Promise((r) => setTimeout(r, 0));
    expect(seen).toHaveLength(1); // still 1 — the second was filtered

    // A different category is unaffected.
    service.publish({
      kind: 'mail.received',
      recipients: ['a@acme.com'],
      title: 'Sam',
      body: 'Invoice',
      href: '/mail/inbox',
      tag: 'mail:1',
    });
    await new Promise((r) => setTimeout(r, 0));
    expect(seen.map((e) => e.kind)).toEqual(['huddle.started', 'mail.received']);
  });
});

describe('login prompt state', () => {
  it('asks an unanswered user, goes quiet for the rest of that login, asks again next login', async () => {
    expect(await service.shouldPrompt('a@acme.com', THIS_LOGIN)).toBe(true);

    await service.recordChoice('a@acme.com', 'dismissed');
    // Same login: a page reload must NOT re-open the dialog.
    expect(await service.shouldPrompt('a@acme.com', THIS_LOGIN)).toBe(false);
    // Next login: ask again, because "Not now" is only a soft no.
    expect(await service.shouldPrompt('a@acme.com', NEXT_LOGIN)).toBe(true);
  });

  it('"Don\'t ask again" holds across every future login', async () => {
    await service.recordChoice('a@acme.com', 'never');
    expect(await service.shouldPrompt('a@acme.com', THIS_LOGIN)).toBe(false);
    expect(await service.shouldPrompt('a@acme.com', NEXT_LOGIN)).toBe(false);
  });

  it('the choice is keyed per ACCOUNT and case-insensitive (follows the user across devices)', async () => {
    await service.recordChoice('Me@Acme.com', 'never');
    expect(await service.shouldPrompt('me@acme.com', NEXT_LOGIN)).toBe(false);
    expect(await service.shouldPrompt('ME@ACME.COM', NEXT_LOGIN)).toBe(false);
    expect(await service.shouldPrompt('other@acme.com', NEXT_LOGIN)).toBe(true); // per user
  });

  it('defaults are returned without persisting anything for a never-seen user', async () => {
    const prefs = await service.getPrefs('ghost@acme.com');
    expect(prefs.promptState).toBe('unset');
    expect(prefs.categories.mail).toBe(true);
  });
});
