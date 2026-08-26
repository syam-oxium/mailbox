'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import type { NotificationEvent, PromptChoice } from '@email-platform/notifications';
import { recordNotificationChoice } from '@app/lib/notification-actions';
import { createCoalescer } from '@app/lib/coalesce';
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
/**
 * How long to wait for a burst of deliveries to settle before refetching the route tree. Long enough
 * to absorb a batch of mail landing together, short enough that the counts still feel live.
 */
const REFRESH_COALESCE_MS = 500;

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

  // New mail changes the sidebar's unread counts — and, in the desktop app, the dock/taskbar badge
  // that mirrors them — so the route tree has to be refetched or an idle window shows a stale count
  // until the user clicks something. Coalesced because a refresh re-runs the whole mail layout's
  // server work, and mail arrives in bursts: ten messages should cost one refresh, not ten.
  const refresh = useMemo(
    () => createCoalescer(() => router.refresh(), REFRESH_COALESCE_MS),
    [router],
  );
  useEffect(() => refresh.cancel, [refresh]);

  // Live stream: only worth opening once the browser will actually display notifications.
  useEffect(() => {
    if (permission !== 'granted') return;
    const source = new EventSource('/api/notifications/stream');
    const onMessage = (ev: MessageEvent<string>) => {
      try {
        const event = JSON.parse(ev.data) as NotificationEvent;
        show(event);
        if (event.kind === 'mail.received') refresh.schedule();
      } catch {
        // A malformed frame must never break the stream.
      }
    };
    source.addEventListener('message', onMessage);
    return () => {
      source.removeEventListener('message', onMessage);
      source.close();
    };
  }, [permission, refresh, show]);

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
