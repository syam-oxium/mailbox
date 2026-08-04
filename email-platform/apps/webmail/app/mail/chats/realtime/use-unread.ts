'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { StreamMessage } from './use-chat-socket';
import type { ConversationVM } from '../view-models';

/** The per-conversation read-state metadata `use-unread` needs to decide how to count an inbound message. */
export interface UnreadSeed {
  conversationId: string;
  /** Server-derived unread count after the read cursor (0 = fully read). */
  unread: number;
  /** Subset of `unread` that @-mentions me (drives the mention pill). */
  mentions: number;
}

/** A map of conversationId -> count. Snapshots are replaced (never mutated) on each update. */
export type CountMap = Record<string, number>;

export interface UseUnreadResult {
  /** Live unread counts by conversation id (active conversation is always 0). */
  unread: CountMap;
  /** Live mention counts by conversation id (active conversation is always 0). */
  mentions: CountMap;
  /**
   * Zero the active conversation's unread/mention counters locally and persist the read cursor via the
   * injected `markRead` action. Idempotent — when nothing is tracked as unread for the conversation it
   * does nothing at all (no server call), so callers may invoke it freely on mount/navigation.
   */
  markActiveRead: (conversationId: string) => void;
  /**
   * Fold one inbound `message.created` into the counters. The shell owns the single SSE subscription
   * and calls this from its `onMessageCreated` handler. Non-active, non-muted, not-from-me messages
   * bump `unread`; mentions bump `mentions` even when muted (tracked silently).
   */
  onInbound: (message: StreamMessage) => void;
}

/** The mention sentinels that address everyone / everyone-present in a conversation. */
const CHANNEL_SENTINELS = new Set(['channel', 'here', '@channel', '@here']);

/** Lower-cased, '@'-stripped comparison so `@Ada@acme.com` and `ada@acme.com` match. */
function normalizeToken(token: string): string {
  return token.replace(/^@/, '').trim().toLowerCase();
}

/**
 * Decide whether an inbound message mentions me. A message mentions me when its `mentions` array
 * contains my email OR one of the `@channel` / `@here` sentinels. Pure — exported for unit testing.
 */
export function messageMentionsMe(
  mentions: readonly string[] | undefined,
  myEmail: string,
): boolean {
  const me = myEmail.toLowerCase();
  for (const raw of mentions ?? []) {
    const token = normalizeToken(raw);
    if (token === me) return true;
    if (CHANNEL_SENTINELS.has(token)) return true;
  }
  return false;
}

/** Build the initial `{ conversationId -> count }` maps from the server seed. */
function seedToMaps(seed: readonly UnreadSeed[]): {
  unread: Record<string, number>;
  mentions: Record<string, number>;
} {
  const unread: Record<string, number> = {};
  const mentions: Record<string, number> = {};
  for (const s of seed) {
    if (s.unread > 0) unread[s.conversationId] = s.unread;
    if (s.mentions > 0) mentions[s.conversationId] = s.mentions;
  }
  return { unread, mentions };
}

export interface UseUnreadOptions {
  /** Server-derived unread/mention rollup to seed from (§3.4). */
  seed: readonly UnreadSeed[];
  /** The signed-in user's email — inbound messages from me never raise a badge. */
  myEmail: string;
  /** The active conversation id (its counters are always kept at zero). */
  activeId: string | null;
  /** Conversation lookup so the hook can read `muted` (muted convs still track, but suppress unread). */
  conversations: readonly ConversationVM[];
  /**
   * Persists the read cursor server-side. Injected so tests can supply a stub. Read through a ref, so
   * the callback identity never re-triggers consumers' effects — this action typically revalidates the
   * route, and an identity-driven re-run would refresh → re-render → re-run in an endless loop.
   */
  markRead: (conversationId: string) => Promise<{ ok: boolean }>;
}

/**
 * Owns the client-side unread / mention state for the sidebar (§3.4). Seeds from the server-derived
 * `unreadSummary`, then maintains counts incrementally from realtime `message.created` events:
 *
 *  - A message from me, in the ACTIVE conversation, or from a MUTED conversation never raises the
 *    unread badge (muted convs still track mentions silently via the mention map). A message in the
 *    active conversation still advances the read cursor via `markRead` (it is being read right now).
 *  - Otherwise `unread` is incremented; if the message mentions me / `@channel` / `@here`, `mentions`
 *    is incremented too.
 *  - When a conversation becomes active, its unread/mention counters are zeroed locally and the read
 *    cursor is persisted via `markRead` — skipped entirely when nothing is tracked as unread.
 *
 * The active conversation is tracked through a ref so the long-lived event handler never needs to be
 * re-created. Returns immutable snapshots so consumers can rely on referential stability between
 * unchanged renders.
 */
export function useUnread({
  seed,
  myEmail,
  activeId,
  conversations,
  markRead,
}: UseUnreadOptions): UseUnreadResult {
  const initial = useMemo(() => seedToMaps(seed), [seed]);
  const [unread, setUnread] = useState<Record<string, number>>(initial.unread);
  const [mentions, setMentions] = useState<Record<string, number>>(initial.mentions);

  // Re-sync to the authoritative server rollup whenever it changes. `seed` (memoized upstream) only
  // changes on a fresh server render — which every mutating action triggers via router.refresh(). This
  // restores server truth the increment-only live path can't self-correct (e.g. a deleted message
  // clearing its count, or a read in another tab); live increments accumulate between refreshes.
  useEffect(() => {
    setUnread(initial.unread);
    setMentions(initial.mentions);
  }, [initial]);

  const me = myEmail.toLowerCase();

  // Keep the freshest activeId + muted-lookup available to the long-lived `onInbound` handler without
  // re-subscribing. `mutedById` is a stable snapshot recomputed only when the conversation set changes.
  const activeIdRef = useRef<string | null>(activeId);
  useEffect(() => {
    activeIdRef.current = activeId;
  }, [activeId]);

  const mutedById = useMemo(() => {
    const map = new Map<string, boolean>();
    for (const c of conversations) map.set(c.id, c.muted);
    return map;
  }, [conversations]);
  const mutedRef = useRef(mutedById);
  useEffect(() => {
    mutedRef.current = mutedById;
  }, [mutedById]);

  // `markRead` rides a ref so callers may pass any closure without destabilizing `markActiveRead` /
  // `onInbound`: the action revalidates the route, so letting its identity into effect deps turns
  // one call into an infinite mark-read → refresh → re-render → mark-read loop (the "Maximum update
  // depth exceeded" on /mail/chats).
  const markReadRef = useRef(markRead);
  useEffect(() => {
    markReadRef.current = markRead;
  }, [markRead]);

  // Latest committed counts, readable synchronously by markActiveRead's idempotence gate.
  const countsRef = useRef({ unread: initial.unread, mentions: initial.mentions });
  useEffect(() => {
    countsRef.current = { unread, mentions };
  }, [unread, mentions]);

  /** Zero a conversation's unread + mention counters locally (immutably drops the key when present). */
  const clearLocal = useCallback((conversationId: string) => {
    setUnread((prev) => {
      if (!(conversationId in prev)) return prev;
      const { [conversationId]: _drop, ...rest } = prev;
      return rest;
    });
    setMentions((prev) => {
      if (!(conversationId in prev)) return prev;
      const { [conversationId]: _drop, ...rest } = prev;
      return rest;
    });
  }, []);

  const markActiveRead = useCallback(
    (conversationId: string) => {
      // Idempotence gate: persist the cursor only when something is actually tracked as unread. The
      // server already marks the active conversation read while rendering the page, so the plain
      // load/navigation path has nothing to do here — and because `markRead` revalidates the route,
      // an unconditional call would schedule a fresh server render on every mount.
      const had =
        (countsRef.current.unread[conversationId] ?? 0) > 0 ||
        (countsRef.current.mentions[conversationId] ?? 0) > 0;
      if (!had) return;
      clearLocal(conversationId);
      void markReadRef.current(conversationId);
    },
    [clearLocal],
  );

  /**
   * Fold one inbound `message.created` into the counters. Exposed so the shell can call it directly
   * from its SSE handler (single subscription owned by `chats-view`).
   */
  const onInbound = useCallback(
    (message: StreamMessage) => {
      const conversationId = message.conversationId;
      // My own message never raises a badge for me.
      if (message.senderEmail.toLowerCase() === me) return;
      // The active conversation is being read right now — it stays at zero. The message still moves
      // the server-side cursor forward: without this, the cursor set at page load goes stale and the
      // next server render resurrects an unread badge for messages the user already watched arrive.
      if (conversationId === activeIdRef.current) {
        void markReadRef.current(conversationId);
        return;
      }
      const muted = mutedRef.current.get(conversationId) ?? false;
      const mentionsMe = messageMentionsMe(message.mentions, me);

      // Muted conversations suppress the unread badge entirely; a mention is tracked silently so the
      // sidebar can still show a subtle dot.
      if (!muted) {
        setUnread((prev) => ({ ...prev, [conversationId]: (prev[conversationId] ?? 0) + 1 }));
      }
      if (mentionsMe) {
        setMentions((prev) => ({ ...prev, [conversationId]: (prev[conversationId] ?? 0) + 1 }));
      }
    },
    [me],
  );

  // Whenever the active conversation changes, ensure it reads as zero locally (belt-and-suspenders:
  // the shell also calls markActiveRead, but this keeps the map honest if props arrive first).
  useEffect(() => {
    if (activeId) clearLocal(activeId);
  }, [activeId, clearLocal]);

  return useMemo(
    () => ({ unread, mentions, markActiveRead, onInbound }),
    [unread, mentions, markActiveRead, onInbound],
  );
}
