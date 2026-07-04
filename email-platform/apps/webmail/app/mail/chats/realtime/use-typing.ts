'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { StreamTyping } from './use-chat-socket';

/** How long after the last keystroke we consider the local user to have stopped typing. */
const IDLE_STOP_MS = 3_000;
/** How long an inbound "X is typing…" line lingers before auto-clearing (no explicit stop needed). */
const REMOTE_CLEAR_MS = 4_000;
/** How often to send a presence heartbeat while the tab is open (§3.3). */
const HEARTBEAT_MS = 25_000;

export interface UseTypingOptions {
  /** The active conversation id, or null when nothing is open. Typing is scoped to this id. */
  conversationId: string | null;
  /** The signed-in user's email — inbound typing from THIS email is ignored (never self-echo). */
  myEmail: string;
  /** Map an email to a display name for the "… is typing" line. Falls back to the email. */
  nameFor: (email: string) => string;
  /** Server action that publishes a typing signal. Debounced by this hook; called sparingly. */
  setTyping: (conversationId: string, isTyping: boolean) => Promise<unknown>;
  /** Server action recording a presence heartbeat. Called on an interval while mounted. */
  heartbeat: () => Promise<unknown>;
}

export interface UseTypingResult {
  /** Human label for the current inbound typists in the active conversation, or null when none. */
  typingLabel: string | null;
  /**
   * Call on every composer keystroke. Fires `setTyping(id, true)` on the FIRST keystroke of a run,
   * then schedules a `setTyping(id, false)` after ~3s idle. Cheap to call on every input event.
   */
  onLocalInput: () => void;
  /** Call when the composer sends / clears, to immediately stop the local typing signal. */
  stopLocalTyping: () => void;
  /** Feed an inbound `typing` SSE event; shows/clears the remote "is typing" line. */
  onTypingEvent: (typing: StreamTyping) => void;
}

/**
 * Typing indicator + presence heartbeat (§3.3), delivered over the existing SSE route.
 *
 * OUTBOUND: `onLocalInput` publishes `setTyping(id, true)` once on the first keystroke of a run and
 * schedules `setTyping(id, false)` after ~3s of idle (or immediately via `stopLocalTyping` on send).
 * We never spam the action on every keystroke — a single `true` covers the whole run, and the idle
 * timer is merely reset while the user keeps typing.
 *
 * INBOUND: `onTypingEvent` records the remote typist (ignoring our own email and any conversation
 * that isn't the active one) with a per-user auto-clear timer (~4s) so a dropped `false` never leaves
 * a stuck "is typing" line. `typingLabel` renders "X is typing…" / "X and Y are typing…".
 *
 * PRESENCE: on mount (and whenever the tab is open) a ~25s interval calls `heartbeat()` so others see
 * us online; it is cleared on unmount. All timers are torn down on unmount / conversation change.
 */
export function useTyping({
  conversationId,
  myEmail,
  nameFor,
  setTyping,
  heartbeat,
}: UseTypingOptions): UseTypingResult {
  const myNorm = myEmail.toLowerCase();

  // Remote typists in the ACTIVE conversation: email -> expiry timestamp (ms). Rendered as a label.
  const [typists, setTypists] = useState<Record<string, number>>({});
  const clearTimersRef = useRef<Map<string, ReturnType<typeof setTimeout>>>(new Map());

  // Local outbound typing state, tracked via refs so the callbacks stay stable.
  const activeIdRef = useRef<string | null>(conversationId);
  const localTypingRef = useRef(false);
  const idleTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    activeIdRef.current = conversationId;
  }, [conversationId]);

  const clearIdleTimer = () => {
    if (idleTimerRef.current) {
      clearTimeout(idleTimerRef.current);
      idleTimerRef.current = null;
    }
  };

  const stopLocalTyping = useCallback(() => {
    clearIdleTimer();
    if (!localTypingRef.current) return;
    localTypingRef.current = false;
    const id = activeIdRef.current;
    if (id) void setTyping(id, false);
  }, [setTyping]);

  const onLocalInput = useCallback(() => {
    const id = activeIdRef.current;
    if (!id) return;
    if (!localTypingRef.current) {
      localTypingRef.current = true;
      void setTyping(id, true);
    }
    // Reset the idle timer on every keystroke; when it fires we publish the single stop signal.
    clearIdleTimer();
    idleTimerRef.current = setTimeout(() => {
      localTypingRef.current = false;
      void setTyping(id, false);
    }, IDLE_STOP_MS);
  }, [setTyping]);

  const onTypingEvent = useCallback(
    (typing: StreamTyping) => {
      // Only the active conversation, and never our own signal (the route already suppresses the
      // self-echo, but we guard defensively).
      if (typing.conversationId !== activeIdRef.current) return;
      if (typing.userEmail.toLowerCase() === myNorm) return;

      const key = typing.userEmail.toLowerCase();
      const timers = clearTimersRef.current;
      const existing = timers.get(key);
      if (existing) clearTimeout(existing);

      if (!typing.isTyping) {
        timers.delete(key);
        setTypists((prev) => {
          if (!(key in prev)) return prev;
          const next = { ...prev };
          delete next[key];
          return next;
        });
        return;
      }

      const clear = setTimeout(() => {
        timers.delete(key);
        setTypists((prev) => {
          if (!(key in prev)) return prev;
          const next = { ...prev };
          delete next[key];
          return next;
        });
      }, REMOTE_CLEAR_MS);
      timers.set(key, clear);
      setTypists((prev) => ({ ...prev, [key]: Date.now() + REMOTE_CLEAR_MS }));
    },
    [myNorm],
  );

  // Clear inbound typists (and their timers) whenever the active conversation changes — a stale
  // "typing" line from the previous room must never bleed into the new one.
  useEffect(() => {
    for (const timer of clearTimersRef.current.values()) clearTimeout(timer);
    clearTimersRef.current.clear();
    setTypists({});
    // stop any local typing carried over from the previous conversation
    localTypingRef.current = false;
    clearIdleTimer();
  }, [conversationId]);

  // Presence heartbeat interval — fire once on mount, then every ~25s; cleared on unmount.
  useEffect(() => {
    void heartbeat();
    const interval = setInterval(() => void heartbeat(), HEARTBEAT_MS);
    return () => clearInterval(interval);
  }, [heartbeat]);

  // Tear down all timers on unmount.
  useEffect(() => {
    const timers = clearTimersRef.current;
    return () => {
      for (const timer of timers.values()) clearTimeout(timer);
      timers.clear();
      if (idleTimerRef.current) clearTimeout(idleTimerRef.current);
    };
  }, []);

  const typingLabel = useMemo(() => {
    const names = Object.keys(typists).map((email) => nameFor(email));
    if (names.length === 0) return null;
    if (names.length === 1) return `${names[0]} is typing…`;
    if (names.length === 2) return `${names[0]} and ${names[1]} are typing…`;
    return `${names[0]}, ${names[1]} and ${names.length - 2} more are typing…`;
  }, [typists, nameFor]);

  return { typingLabel, onLocalInput, stopLocalTyping, onTypingEvent };
}
