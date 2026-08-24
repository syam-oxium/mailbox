import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, waitFor, act } from '@testing-library/react';

const recordNotificationChoice = vi.fn(async () => ({ ok: true }));
const push = vi.fn();

vi.mock('next/navigation', () => ({ useRouter: () => ({ push }) }));
vi.mock('@app/lib/notification-actions', () => ({
  recordNotificationChoice: (...a: unknown[]) => recordNotificationChoice(...(a as [])),
}));

import { NotificationRuntime } from '@app/app/mail/notifications/notification-runtime';

/** Stub `Notification` with a controllable permission + a record of what was shown. */
function stubNotification(permission: 'default' | 'granted' | 'denied', grantWith = 'granted') {
  const shown: Array<{ title: string; options?: Record<string, unknown> }> = [];
  class FakeNotification {
    static permission = permission;
    static requestPermission = vi.fn(async () => {
      FakeNotification.permission = grantWith as typeof permission;
      return grantWith;
    });
    onclick: (() => void) | null = null;
    constructor(
      public title: string,
      public options?: Record<string, unknown>,
    ) {
      shown.push({ title, options });
      last = this;
    }
    close = vi.fn();
  }
  let last: FakeNotification | null = null;
  vi.stubGlobal('Notification', FakeNotification);
  return { shown, ctor: FakeNotification, latest: () => last };
}

/** Stub `EventSource`, exposing the instance so a test can push a frame through it. */
function stubEventSource() {
  const instances: FakeSource[] = [];
  class FakeSource {
    listeners: Record<string, ((e: MessageEvent<string>) => void)[]> = {};
    closed = false;
    constructor(public url: string) {
      instances.push(this);
    }
    addEventListener(type: string, fn: (e: MessageEvent<string>) => void) {
      (this.listeners[type] ??= []).push(fn);
    }
    removeEventListener(type: string, fn: (e: MessageEvent<string>) => void) {
      this.listeners[type] = (this.listeners[type] ?? []).filter((f) => f !== fn);
    }
    close() {
      this.closed = true;
    }
    emit(data: unknown) {
      for (const fn of this.listeners.message ?? []) {
        fn({ data: JSON.stringify(data) } as MessageEvent<string>);
      }
    }
  }
  vi.stubGlobal('EventSource', FakeSource);
  return instances;
}

const huddleEvent = {
  id: 'ntf-1',
  kind: 'huddle.invited',
  ts: '2026-08-24T10:00:00.000Z',
  recipients: ['me@acme.com'],
  title: 'Sam Smith is inviting you to a huddle',
  body: 'Join the huddle in #general',
  href: '/mail/chats?c=conv-1&huddle=1',
  tag: 'huddle-invite:conv-1',
};

beforeEach(() => {
  recordNotificationChoice.mockClear();
  push.mockClear();
});
afterEach(() => {
  vi.unstubAllGlobals();
});

describe('NotificationRuntime — asking on login', () => {
  it('asks when the account permits it and the browser is undecided', async () => {
    stubNotification('default');
    stubEventSource();
    render(<NotificationRuntime mayPrompt />);
    expect(await screen.findByText('Turn on notifications?')).toBeInTheDocument();
  });

  it('never asks an account that chose "Don\'t ask again"', async () => {
    stubNotification('default');
    stubEventSource();
    render(<NotificationRuntime mayPrompt={false} />);
    await waitFor(() =>
      expect(screen.queryByText('Turn on notifications?')).not.toBeInTheDocument(),
    );
  });

  it('never asks when the browser already granted or denied', async () => {
    for (const perm of ['granted', 'denied'] as const) {
      stubNotification(perm);
      stubEventSource();
      const { unmount } = render(<NotificationRuntime mayPrompt />);
      await waitFor(() =>
        expect(screen.queryByText('Turn on notifications?')).not.toBeInTheDocument(),
      );
      unmount();
      vi.unstubAllGlobals();
    }
  });

  it('"Enable" requests the real browser permission and records the acceptance', async () => {
    const { ctor } = stubNotification('default');
    stubEventSource();
    render(<NotificationRuntime mayPrompt />);
    fireEvent.click(await screen.findByRole('button', { name: 'Enable notifications' }));
    await waitFor(() => expect(ctor.requestPermission).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(recordNotificationChoice).toHaveBeenCalledWith('enabled'));
  });

  it('a browser-level refusal is stored as the SOFT no, so a later reset re-asks', async () => {
    const { ctor } = stubNotification('default', 'denied');
    stubEventSource();
    render(<NotificationRuntime mayPrompt />);
    fireEvent.click(await screen.findByRole('button', { name: 'Enable notifications' }));
    await waitFor(() => expect(ctor.requestPermission).toHaveBeenCalled());
    await waitFor(() => expect(recordNotificationChoice).toHaveBeenCalledWith('dismissed'));
  });

  it('"Don\'t ask again" stores the permanent choice and closes the dialog', async () => {
    stubNotification('default');
    stubEventSource();
    render(<NotificationRuntime mayPrompt />);
    fireEvent.click(await screen.findByRole('button', { name: "Don't ask again" }));
    await waitFor(() => expect(recordNotificationChoice).toHaveBeenCalledWith('never'));
    await waitFor(() =>
      expect(screen.queryByText('Turn on notifications?')).not.toBeInTheDocument(),
    );
  });
});

describe('NotificationRuntime — live notifications', () => {
  it('opens the stream only once permission is granted', async () => {
    stubNotification('default');
    const sources = stubEventSource();
    const { unmount } = render(<NotificationRuntime mayPrompt />);
    await waitFor(() => expect(screen.queryByText('Turn on notifications?')).toBeInTheDocument());
    expect(sources).toHaveLength(0); // not granted yet — nothing to receive
    unmount();

    vi.unstubAllGlobals();
    stubNotification('granted');
    const granted = stubEventSource();
    render(<NotificationRuntime mayPrompt={false} />);
    await waitFor(() => expect(granted).toHaveLength(1));
    expect(granted[0]!.url).toBe('/api/notifications/stream');
  });

  it('raises an OS notification for a streamed event and joins the call when clicked', async () => {
    const { shown, latest } = stubNotification('granted');
    const sources = stubEventSource();
    render(<NotificationRuntime mayPrompt={false} />);
    await waitFor(() => expect(sources).toHaveLength(1));

    act(() => sources[0]!.emit(huddleEvent));

    await waitFor(() => expect(shown).toHaveLength(1));
    expect(shown[0]).toMatchObject({
      title: 'Sam Smith is inviting you to a huddle',
      options: { body: 'Join the huddle in #general', tag: 'huddle-invite:conv-1' },
    });

    // Clicking joins the huddle directly via the auto-join deep link.
    act(() => latest()!.onclick!());
    expect(push).toHaveBeenCalledWith('/mail/chats?c=conv-1&huddle=1');
  });

  it('a malformed frame never breaks the stream', async () => {
    const { shown } = stubNotification('granted');
    const sources = stubEventSource();
    render(<NotificationRuntime mayPrompt={false} />);
    await waitFor(() => expect(sources).toHaveLength(1));

    act(() => {
      for (const fn of sources[0]!.listeners.message ?? []) {
        fn({ data: 'not json' } as MessageEvent<string>);
      }
    });
    act(() => sources[0]!.emit(huddleEvent));
    await waitFor(() => expect(shown).toHaveLength(1)); // recovered
  });

  it('closes the stream on unmount', async () => {
    stubNotification('granted');
    const sources = stubEventSource();
    const { unmount } = render(<NotificationRuntime mayPrompt={false} />);
    await waitFor(() => expect(sources).toHaveLength(1));
    unmount();
    expect(sources[0]!.closed).toBe(true);
  });
});
