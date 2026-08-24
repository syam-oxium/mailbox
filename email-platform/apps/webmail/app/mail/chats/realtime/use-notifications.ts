'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { StreamMessage } from './use-chat-socket';
import type { ConversationVM } from '../view-models';
import { messageMentionsMe } from './use-unread';
import { parseHuddleRing } from '../huddle/ring';

/** The tri-state of the browser's Web Notifications permission (mirrors `NotificationPermission`). */
export type NotifyPermission = 'default' | 'granted' | 'denied' | 'unsupported';

export interface UseNotificationsResult {
  /** Current permission — 'unsupported' when the Notification API is absent (SSR / old browsers). */
  permission: NotifyPermission;
  /** Whether we can prompt (permission is 'default' and the API exists). */
  canRequest: boolean;
  /**
   * Request permission from an EXPLICIT user gesture (settings toggle / first send). NEVER call on
   * load. Resolves to the resulting permission. A no-op (returns current permission) when already
   * decided or unsupported.
   */
  requestPermission: () => Promise<NotifyPermission>;
  /**
   * Consider firing a desktop notification for an inbound `message.created`. Fires only when
   * permission is granted, the tab is hidden, the message isn't mine, the conversation isn't muted,
   * and (it's a DM OR it mentions me OR its pref === 'all'). The `tag` collapses repeats per
   * conversation; clicking focuses the tab and routes to `?c=<id>`.
   */
  notify: (message: StreamMessage) => void;
}

/** A minimal structural view of the global `Notification` constructor, so tests can stub it. */
interface NotificationLike {
  close: () => void;
  onclick: ((this: unknown, ev: unknown) => void) | null;
}
interface NotificationCtor {
  new (title: string, options?: { body?: string; tag?: string; icon?: string }): NotificationLike;
  permission: 'default' | 'granted' | 'denied';
  requestPermission: () => Promise<'default' | 'granted' | 'denied'>;
}

/** Resolve the global `Notification` ctor if the API exists in this environment, else null. */
function getNotificationCtor(): NotificationCtor | null {
  if (typeof window === 'undefined') return null;
  const ctor = (window as unknown as { Notification?: NotificationCtor }).Notification;
  return typeof ctor === 'function' ? ctor : null;
}

/** The reserved sender of huddle lifecycle posts ("🎧 Huddle started" / "Huddle ended …"). */
const SYSTEM_SENDER = 'system';

/** True when the document is currently hidden (background/other tab). Guarded for SSR. */
function isTabHidden(): boolean {
  return typeof document !== 'undefined' && document.hidden;
}

export interface UseNotificationsOptions {
  /** The signed-in user's email — messages from me never notify. */
  myEmail: string;
  /** Conversation lookup for kind / muted / pref / title at notify-time. */
  conversations: readonly ConversationVM[];
  /** Focus the tab and route to `?c=<id>` when a notification is clicked. */
  onOpenConversation: (conversationId: string) => void;
}

/**
 * Web Notifications (§3.4). Permission is requested ONLY on an explicit gesture via `requestPermission`
 * — never on mount (there is no effect that calls it). `notify(message)` applies the desktop rules:
 * granted + tab hidden + not mine + not muted + (DM | mention | pref==='all'). The `tag` collapses
 * repeats so a burst in one conversation shows a single, updated notification. Clicking focuses the tab
 * and routes to the conversation. In-app toasts for the active tab are intentionally NOT fired here.
 */
export function useNotifications({
  myEmail,
  conversations,
  onOpenConversation,
}: UseNotificationsOptions): UseNotificationsResult {
  const me = myEmail.toLowerCase();

  const [permission, setPermission] = useState<NotifyPermission>(() => {
    const ctor = getNotificationCtor();
    return ctor ? ctor.permission : 'unsupported';
  });

  // Stable conversation lookup for the long-lived `notify` handler.
  const byId = useMemo(() => {
    const map = new Map<string, ConversationVM>();
    for (const c of conversations) map.set(c.id, c);
    return map;
  }, [conversations]);
  const byIdRef = useRef(byId);
  useEffect(() => {
    byIdRef.current = byId;
  }, [byId]);

  const onOpenRef = useRef(onOpenConversation);
  useEffect(() => {
    onOpenRef.current = onOpenConversation;
  }, [onOpenConversation]);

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

  const notify = useCallback(
    (message: StreamMessage) => {
      const ctor = getNotificationCtor();
      if (!ctor || ctor.permission !== 'granted') return;
      if (!isTabHidden()) return; // active tab: no desktop notification (toast handled elsewhere)
      if (message.senderEmail.toLowerCase() === me) return;

      // Huddle lifecycle and huddle rings arrive as ordinary chat messages, but the APP-WIDE
      // notification runtime (CAP-NTF) already raises a purpose-built notification for both — one
      // that names the huddle and whose click auto-joins the call. Notifying here as well would
      // show the user two popups for one event, with different tags so the OS cannot collapse
      // them. The app-wide one wins because it also works outside the chats screen.
      if (message.senderEmail.toLowerCase() === SYSTEM_SENDER) return;
      if (parseHuddleRing(message.body)) return;

      const conversation = byIdRef.current.get(message.conversationId);
      if (!conversation || conversation.muted) return;

      const mentionsMe = messageMentionsMe(message.mentions, me);
      const isDm = conversation.kind === 'dm';
      const prefAll = conversation.notificationPref === 'all';
      if (!(isDm || mentionsMe || prefAll)) return;

      const title = isDm ? conversation.title : `#${conversation.title}`;
      // A formatted message stores sanitized HTML in `body`; strip the tags so the OS notification
      // shows a clean text preview instead of literal <strong>…</strong> markup.
      const preview =
        message.format === 'html' ? message.body.replace(/<[^>]+>/g, '') : message.body;
      const notification = new ctor(title, {
        body: preview,
        tag: message.conversationId, // collapses repeats for the same conversation
      });
      notification.onclick = () => {
        if (typeof window !== 'undefined') window.focus();
        onOpenRef.current(message.conversationId);
        notification.close();
      };
    },
    [me],
  );

  const canRequest = permission === 'default';

  return { permission, canRequest, requestPermission, notify };
}
