import { describe, it, expect } from 'vitest';
import { shouldDisplay, shouldShowPrompt } from '@app/app/mail/notifications/notification-display';
import type { NotificationEvent } from '@email-platform/notifications';

const event = (kind: NotificationEvent['kind']): NotificationEvent => ({
  id: 'ntf-1',
  kind,
  ts: '2026-08-24T10:00:00.000Z',
  recipients: ['me@acme.com'],
  title: 't',
  body: 'b',
  href: '/mail/chats?c=conv-1&huddle=1',
  tag: 'tag',
});

describe('shouldDisplay (when an OS notification interrupts)', () => {
  it('ambient events only interrupt when the tab is in the background', () => {
    for (const kind of ['mail.received', 'huddle.started'] as const) {
      expect(shouldDisplay(event(kind), { hidden: true })).toBe(true);
      expect(shouldDisplay(event(kind), { hidden: false })).toBe(false);
    }
  });

  it('a direct huddle invitation always shows — a ring seen late is a missed call', () => {
    expect(shouldDisplay(event('huddle.invited'), { hidden: false })).toBe(true);
    expect(shouldDisplay(event('huddle.invited'), { hidden: true })).toBe(true);
  });
});

describe('shouldShowPrompt (login prompt gating)', () => {
  it('shows only when permitted server-side AND the browser is still undecided', () => {
    expect(shouldShowPrompt(true, 'default')).toBe(true);
  });

  it('never shows once the account chose "Don\'t ask again"', () => {
    expect(shouldShowPrompt(false, 'default')).toBe(false);
  });

  it('does not nag when permission is already granted or hard-denied, or unsupported', () => {
    expect(shouldShowPrompt(true, 'granted')).toBe(false);
    expect(shouldShowPrompt(true, 'denied')).toBe(false);
    expect(shouldShowPrompt(true, 'unsupported')).toBe(false);
  });
});
