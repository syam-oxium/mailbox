import { describe, it, expect, vi, afterEach } from 'vitest';
import { renderHook, act } from '@testing-library/react';
import { useNotifications } from '@app/app/mail/chats/realtime/use-notifications';
import { buildRingMessageHtml } from '@app/app/mail/chats/huddle/ring';

/**
 * Guards the ONE-notification-per-event rule. Huddle lifecycle posts and huddle rings travel as
 * ordinary chat messages, so without an explicit exclusion the chats screen would raise its own
 * desktop notification on top of the app-wide one (CAP-NTF) — two popups, different tags, so the
 * OS cannot collapse them.
 */

function stubGrantedNotification() {
  const shown: string[] = [];
  class FakeNotification {
    static permission = 'granted' as const;
    static requestPermission = vi.fn(async () => 'granted' as const);
    onclick: (() => void) | null = null;
    constructor(public title: string) {
      shown.push(title);
    }
    close = vi.fn();
  }
  vi.stubGlobal('Notification', FakeNotification);
  // The hook only notifies for a BACKGROUND tab.
  vi.spyOn(document, 'hidden', 'get').mockReturnValue(true);
  return shown;
}

const CONV = 'conv-dm-1';
const conversations = [
  { id: CONV, kind: 'dm', title: 'Sam Smith', muted: false, notificationPref: 'all' },
] as never;

function message(overrides: Record<string, unknown>) {
  return {
    id: 'm1',
    conversationId: CONV,
    senderEmail: 'sam@acme.com',
    body: 'hello there',
    format: 'text',
    mentions: [],
    ...overrides,
  } as never;
}

function setup() {
  return renderHook(() =>
    useNotifications({ myEmail: 'me@acme.com', conversations, onOpenConversation: vi.fn() }),
  );
}

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('chat desktop notifications defer to the app-wide huddle notifications', () => {
  it('still notifies for an ordinary DM (the baseline it must not break)', () => {
    const shown = stubGrantedNotification();
    const { result } = setup();
    act(() => result.current.notify(message({})));
    expect(shown).toEqual(['Sam Smith']);
  });

  it('does NOT notify for a huddle lifecycle post from the system sender', () => {
    const shown = stubGrantedNotification();
    const { result } = setup();
    act(() => result.current.notify(message({ senderEmail: 'system', body: '🎧 Huddle started' })));
    expect(shown).toEqual([]); // huddle.started covers this, with a click that joins the call
  });

  it('does NOT notify for a huddle ring message', () => {
    const shown = stubGrantedNotification();
    const { result } = setup();
    act(() =>
      result.current.notify(
        message({
          body: buildRingMessageHtml('sam@acme.com', 'general', 'conv-9'),
          format: 'html',
        }),
      ),
    );
    expect(shown).toEqual([]); // huddle.invited covers this
  });

  it('a normal message that merely mentions a huddle is unaffected', () => {
    const shown = stubGrantedNotification();
    const { result } = setup();
    act(() => result.current.notify(message({ body: 'can we huddle later?' })));
    expect(shown).toEqual(['Sam Smith']);
  });
});
