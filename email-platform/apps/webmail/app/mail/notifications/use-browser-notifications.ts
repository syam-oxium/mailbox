'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import type { NotificationEvent } from '@email-platform/notifications';
import { shouldDisplay } from './notification-display';

/** Permission tri-state plus 'unsupported' for SSR and browsers without the Notification API. */
export type NotifyPermission = 'default' | 'granted' | 'denied' | 'unsupported';

/** Structural view of the global `Notification` ctor so tests can stub it. */
interface NotificationLike {
  close: () => void;
  onclick: ((this: unknown, ev: unknown) => void) | null;
}
interface NotificationCtor {
  new (
    title: string,
    options?: { body?: string; tag?: string; icon?: string; renotify?: boolean },
  ): NotificationLike;
  permission: 'default' | 'granted' | 'denied';
  requestPermission: () => Promise<'default' | 'granted' | 'denied'>;
}

function getNotificationCtor(): NotificationCtor | null {
  if (typeof window === 'undefined') return null;
  const ctor = (window as unknown as { Notification?: NotificationCtor }).Notification;
  return typeof ctor === 'function' ? ctor : null;
}

export interface UseBrowserNotificationsResult {
  permission: NotifyPermission;
  /** Ask the browser for permission. MUST be called from a real user gesture. */
  requestPermission: () => Promise<NotifyPermission>;
  /** Raise an OS notification for an event, honouring the display policy. */
  show: (event: NotificationEvent) => void;
}

/**
 * Browser Notifications for the whole app (CAP-NTF). Permission is only ever requested from an
 * explicit user gesture (the login prompt's "Enable" button) — never on mount, which browsers
 * penalise and users experience as a hijack.
 *
 * Clicking a notification focuses the tab and navigates to the event's `href`. For huddles that href
 * is the auto-join deep link, so a click lands the user straight in the call.
 */
export function useBrowserNotifications(
  onNavigate: (href: string) => void,
): UseBrowserNotificationsResult {
  const [permission, setPermission] = useState<NotifyPermission>('unsupported');

  // Resolve the real permission after mount so server and first client render agree (no hydration
  // mismatch from reading a browser-only API during SSR).
  useEffect(() => {
    const ctor = getNotificationCtor();
    setPermission(ctor ? ctor.permission : 'unsupported');
  }, []);

  const navigateRef = useRef(onNavigate);
  useEffect(() => {
    navigateRef.current = onNavigate;
  }, [onNavigate]);

  const requestPermission = useCallback(async (): Promise<NotifyPermission> => {
    const ctor = getNotificationCtor();
    if (!ctor) {
      setPermission('unsupported');
      return 'unsupported';
    }
    if (ctor.permission !== 'default') {
      setPermission(ctor.permission);
      return ctor.permission;
    }
    const result = await ctor.requestPermission();
    setPermission(result);
    return result;
  }, []);

  const show = useCallback((event: NotificationEvent) => {
    const ctor = getNotificationCtor();
    if (!ctor || ctor.permission !== 'granted') return;
    const hidden = typeof document !== 'undefined' && document.hidden;
    if (!shouldDisplay(event, { hidden })) return;

    const notification = new ctor(event.title, {
      body: event.body,
      // Collapses a burst for the same subject into one notification instead of a stack.
      tag: event.tag,
      // No `icon`: the app's manifest declares /icons/* but those files are not in `public`, and a
      // 404 per notification is worse than the browser's own default badge. Add it here once the
      // icon set actually ships.
    });
    notification.onclick = () => {
      if (typeof window !== 'undefined') window.focus();
      navigateRef.current(event.href);
      notification.close();
    };
  }, []);

  return { permission, requestPermission, show };
}
