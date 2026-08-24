'use client';

import { useCallback, useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import type { NotificationEvent, PromptChoice } from '@email-platform/notifications';
import { recordNotificationChoice } from '@app/lib/notification-actions';
import { useBrowserNotifications } from './use-browser-notifications';
import { shouldShowPrompt } from './notification-display';
import { NotificationPrompt } from './notification-prompt';

/**
 * App-wide browser-notification runtime (CAP-NTF), mounted once in the authenticated mail shell so
 * it keeps running on every screen — mail, calendar, chats, drive.
 *
 * Two jobs:
 *  1. Ask, on each login, whether to enable notifications — unless the account has answered
 *     "Don't ask again" (`mayPrompt`, resolved server-side) or the browser permission is already
 *     decided.
 *  2. Once granted, hold one SSE connection to `/api/notifications/stream` and raise an OS
 *     notification for each addressed event. Clicking one focuses the tab and routes to the event's
 *     href — for huddles that is the auto-join deep link, so the click lands in the call.
 */
export function NotificationRuntime({ mayPrompt }: { mayPrompt: boolean }) {
  const router = useRouter();
  const navigate = useCallback((href: string) => router.push(href), [router]);
  const { permission, requestPermission, show } = useBrowserNotifications(navigate);

  // Answered in this tab already — suppresses the dialog immediately without waiting for the
  // server round-trip or a re-render of the layout.
  const [answered, setAnswered] = useState(false);
  const [busy, setBusy] = useState(false);

  const open = !answered && shouldShowPrompt(mayPrompt, permission);

  const answer = useCallback(async (choice: PromptChoice) => {
    setAnswered(true);
    // Fire-and-forget: the dialog has already closed, and a failed preference write must not block
    // the user. The worst case is being asked again next login.
    void recordNotificationChoice(choice);
  }, []);

  const onEnable = useCallback(async () => {
    setBusy(true);
    try {
      // Must run inside this click — browsers only honour a permission request from a gesture.
      const result = await requestPermission();
      // 'granted' is a real yes. A browser-level refusal is recorded as the SOFT no, so if the user
      // later clears the site permission we ask again rather than staying silent forever.
      await answer(result === 'granted' ? 'enabled' : 'dismissed');
    } finally {
      setBusy(false);
    }
  }, [answer, requestPermission]);

  // Live stream: only worth opening once the browser will actually display notifications.
  useEffect(() => {
    if (permission !== 'granted') return;
    const source = new EventSource('/api/notifications/stream');
    const onMessage = (ev: MessageEvent<string>) => {
      try {
        const event = JSON.parse(ev.data) as NotificationEvent;
        show(event);
        // New mail changes the sidebar's unread counts — and, in the desktop app, the dock/taskbar
        // badge that mirrors them. Without this refresh both stay at whatever the last navigation
        // rendered, so an idle window shows a stale count until the user clicks something.
        if (event.kind === 'mail.received') router.refresh();
      } catch {
        // A malformed frame must never break the stream.
      }
    };
    source.addEventListener('message', onMessage);
    return () => {
      source.removeEventListener('message', onMessage);
      source.close();
    };
  }, [permission, router, show]);

  return (
    <NotificationPrompt
      open={open}
      busy={busy}
      onEnable={() => void onEnable()}
      onDismiss={() => void answer('dismissed')}
      onNever={() => void answer('never')}
    />
  );
}
