'use client';

import { useCallback, useMemo, useState } from 'react';
import type { StreamPresence } from './use-chat-socket';

export interface UsePresenceOptions {
  /** The signed-in user's email — always treated as online so our own dots render immediately. */
  myEmail: string;
  /** Optional seed of emails already known online (from an initial SSE snapshot the route pushes). */
  initialOnline?: string[];
}

export interface UsePresenceResult {
  /** Whether `email` is currently online (case-insensitive). The signed-in user is always online. */
  isOnline: (email: string) => boolean;
  /** Feed an inbound `presence` SSE event; adds/removes the subject from the online set. */
  onPresenceEvent: (presence: StreamPresence) => void;
}

/**
 * Presence set (§3.3): maintains the set of currently-online emails from inbound `presence` SSE
 * events, seeded from the route's initial online snapshot. The signed-in user is always considered
 * online (their own dots should paint without waiting for their own heartbeat to echo back). Consumed
 * to render a small green dot on DM rows, message avatars, and the DM/channel header. Presence is
 * ephemeral — this set lives only for the tab's lifetime and is never persisted.
 */
export function usePresence({
  myEmail,
  initialOnline = [],
}: UsePresenceOptions): UsePresenceResult {
  const myNorm = myEmail.toLowerCase();

  const [online, setOnline] = useState<Set<string>>(
    () => new Set(initialOnline.map((e) => e.toLowerCase())),
  );

  const onPresenceEvent = useCallback((presence: StreamPresence) => {
    const key = presence.userEmail.toLowerCase();
    setOnline((prev) => {
      const has = prev.has(key);
      if (presence.online) {
        if (has) return prev;
        const next = new Set(prev);
        next.add(key);
        return next;
      }
      if (!has) return prev;
      const next = new Set(prev);
      next.delete(key);
      return next;
    });
  }, []);

  const isOnline = useCallback(
    (email: string): boolean => {
      const key = email.toLowerCase();
      if (key === myNorm) return true;
      return online.has(key);
    },
    [online, myNorm],
  );

  return useMemo(() => ({ isOnline, onPresenceEvent }), [isOnline, onPresenceEvent]);
}
