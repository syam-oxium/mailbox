'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { WorkspaceSidebar } from './sidebar/workspace-sidebar';
import { ChannelHeader } from './header/channel-header';
import { BookmarksBar } from './header/bookmarks-bar';
import { MessageList } from './thread/message-list';
import { ChannelIntro } from './thread/channel-intro';
import { Composer } from './thread/composer';
import { ThreadPanel } from './thread/thread-panel';
import { ThreadsView } from './thread/threads-view';
import { ForwardMessageModal } from './thread/forward-message-modal';
import type { CalendarMentionRef, ForwardTargetVM } from './thread/types';
import type { AttachmentDraftRef } from '@app/lib/chat-attachments';
import { HuddleDock } from './huddle/huddle-dock';
import { mintHuddleTicket, type ActiveHuddleView, type HuddleTicket } from './huddle/actions';
import { parseHuddleRing, huddleJoinUrl } from './huddle/ring';
import { Button } from '@email-platform/ui';
import { Headphones } from 'lucide-react';
import {
  useChatSocket,
  type StreamMessage,
  type ChatSocketHandlers,
} from './realtime/use-chat-socket';
import { useUnread, type UnreadSeed } from './realtime/use-unread';
import { useNotifications } from './realtime/use-notifications';
import { useTyping } from './realtime/use-typing';
import { usePresence } from './realtime/use-presence';
import {
  sendChatMessage,
  addReaction,
  removeReaction,
  editMessage,
  deleteMessage,
  setStarred as setStarredAction,
  markReadAction,
  setTypingAction,
  heartbeatAction,
  moveConversationToSectionAction,
  setSectionCollapsedAction,
  pinMessageAction,
  unpinMessageAction,
  forwardMessageAction,
  deleteChannel as deleteChannelAction,
  setConversationHidden,
} from './actions';
import type {
  ChatsMe,
  ConversationVM,
  MessageVM,
  OrgUserVM,
  SidebarSectionVM,
  ThreadSummaryVM,
} from './view-models';
import type { UnreadSummary } from '@email-platform/chat';
import { chatMarkdownToHtml, sanitizeEmailHtml } from '@email-platform/ui';

// Re-export the serializable VMs so existing importers (`./page`, tests) keep resolving them here.
export type {
  ChatsMe,
  ConversationVM,
  MessageVM,
  OrgUserVM,
  SidebarSectionVM,
} from './view-models';

export interface ChatsViewProps {
  me: ChatsMe;
  conversations: ConversationVM[];
  /** The signed-in user's custom sidebar sections (Slack "Create section"). Defaults to empty. */
  sections?: SidebarSectionVM[];
  /** The active conversation's id (from `?c=`), or null when there is nothing to show. */
  activeId: string | null;
  /** The active conversation's recent messages (top-level, oldest first) mapped to MessageVM. */
  messages: MessageVM[];
  orgUsers: OrgUserVM[];
  /**
   * Per-conversation unread/mention rollup derived on the server (§3.4). Optional and redundant with
   * the `unread`/`mentions` fields already on each `ConversationVM` — provided as the array form for
   * clients that prefer to seed a `use-unread` map and maintain it incrementally from realtime events.
   */
  unreadSummary?: UnreadSummary[];
  /**
   * Emails already known online at first paint (§3.3). The SSE route also pushes a presence snapshot
   * on connect, so this is an optional optimization to avoid a flash of "no dots" while the stream
   * connects. Defaults to empty.
   */
  onlineSeed?: string[];
  /**
   * The active huddle (if any) in the ACTIVE conversation at first paint (§5.5), for the header badge.
   * Server-read via `getActiveHuddle`; `null`/undefined = no live huddle. Refreshed on navigation.
   */
  activeHuddle?: ActiveHuddleView | null;
  /**
   * True when the URL carried `?huddle=1` (Stage 2): auto-join the active conversation's huddle on
   * arrival. Set by the ring message's "Join huddle" link and the dock's Copy link.
   */
  autoJoinHuddle?: boolean;
}

/**
 * Aggregate a stream message's raw `reactions` map (emoji -> emails) into the display shape the
 * thread's `MessageList` expects: `{ emoji, count, mine }[]`. Pure; used when an inbound realtime
 * message replaces/patches an optimistic row.
 */
function aggregateReactions(
  reactions: Record<string, string[]> | undefined,
  meEmail: string,
): { emoji: string; count: number; mine: boolean }[] {
  const me = meEmail.toLowerCase();
  return Object.entries(reactions ?? {})
    .map(([emoji, emails]) => ({
      emoji,
      count: emails.length,
      mine: emails.some((e) => e.toLowerCase() === me),
    }))
    .filter((r) => r.count > 0);
}

/**
 * Chats client shell (§3.5). Three regions: LEFT `WorkspaceSidebar`, CENTER (`ChannelHeader` +
 * `MessageList` + `Composer`). Owns the optimistic thread state and the SSE subscription (via
 * `useChatSocket`), routing typed envelopes: message.created appends (deduped by id),
 * message.updated/deleted and reaction.updated patch the row in place, and conversation.updated
 * triggers a `router.refresh()` so the server re-renders sidebar/header metadata. All writes go
 * through server actions with optimistic UI. The thread components are consumed from `./thread`.
 */
export function ChatsView({
  me,
  conversations,
  sections = [],
  activeId,
  messages,
  orgUsers,
  unreadSummary,
  onlineSeed,
  activeHuddle = null,
  autoJoinHuddle = false,
}: ChatsViewProps) {
  const router = useRouter();

  // Seed the unread hook from the server-derived summary when provided; otherwise fall back to the
  // per-conversation `unread`/`mentions` fields already on each VM (they carry the same rollup).
  const unreadSeed = useMemo<UnreadSeed[]>(() => {
    if (unreadSummary && unreadSummary.length > 0) {
      return unreadSummary.map((s) => ({
        conversationId: s.conversationId,
        unread: s.unread,
        mentions: s.mentions,
      }));
    }
    return conversations.map((c) => ({
      conversationId: c.id,
      unread: c.unread,
      mentions: c.mentions,
    }));
  }, [unreadSummary, conversations]);

  const routeToConversation = useCallback(
    (id: string) => router.push(`/mail/chats?c=${encodeURIComponent(id)}`),
    [router],
  );

  const { unread, mentions, markActiveRead, onInbound } = useUnread({
    seed: unreadSeed,
    myEmail: me.email,
    activeId,
    conversations,
    // The stable module-level action ref (NOT a fresh inline closure) — same rule as setTyping/
    // heartbeat below. A per-render closure gave `markActiveRead` a new identity every render, so the
    // mark-active-read effect re-ran (and revalidated, and re-rendered) in an endless loop.
    markRead: markReadAction,
  });

  const notifications = useNotifications({
    myEmail: me.email,
    conversations,
    onOpenConversation: routeToConversation,
  });

  // email -> friendly display name, for labelling LIVE inbound messages (the envelope carries only
  // senderEmail; server-rendered rows already carry senderName). Falls back to the email.
  const nameByEmail = useMemo(() => {
    const map = new Map<string, string>();
    map.set(me.email.toLowerCase(), me.name);
    for (const u of orgUsers) map.set(u.email.toLowerCase(), u.name);
    return map;
  }, [me, orgUsers]);

  const nameFor = useCallback(
    (email: string) => nameByEmail.get(email.toLowerCase()) ?? email,
    [nameByEmail],
  );

  // Presence (§3.3): an online set maintained from `presence` SSE events, seeded from the route/prop.
  const { isOnline, onPresenceEvent } = usePresence({
    myEmail: me.email,
    initialOnline: onlineSeed,
  });

  // Typing indicator + presence heartbeat (§3.3), scoped to the active conversation.
  const { typingLabel, onLocalInput, stopLocalTyping, onTypingEvent } = useTyping({
    conversationId: activeId,
    myEmail: me.email,
    nameFor,
    // Pass the stable module-level action refs directly (NOT fresh inline closures) so the typing
    // hook's 25s heartbeat interval isn't torn down + re-created (and re-fired) on every re-render.
    setTyping: setTypingAction,
    heartbeat: heartbeatAction,
  });

  // Right-docked thread panel (§5 Phase 3): the open parent message, or null when closed. The Threads
  // center VIEW is a separate toggle that replaces the conversation pane.
  const [openThreadParent, setOpenThreadParent] = useState<MessageVM | null>(null);
  const [showThreads, setShowThreads] = useState(false);
  // The most recent live reply (message.created with a threadParentId) for the panel to append.
  const [liveThreadReply, setLiveThreadReply] = useState<MessageVM | null>(null);

  // The thread is seeded from the server payload and grown by optimistic sends + inbound realtime.
  // Keyed by id so re-renders/reconnects never duplicate a line. Reset when the active conversation
  // or its server-rendered history changes (route change re-fetches server-side).
  const [thread, setThread] = useState<MessageVM[]>(messages);
  useEffect(() => {
    setThread(messages);
  }, [messages, activeId]);

  // Keep the freshest activeId available to the (long-lived) realtime handlers without re-subscribing.
  const activeIdRef = useRef<string | null>(activeId);
  useEffect(() => {
    activeIdRef.current = activeId;
  }, [activeId]);

  // Route the unread-folding + desktop-notification side effects through refs so the SSE handlers
  // stay referentially stable (a single subscription for the shell's lifetime).
  const onInboundRef = useRef(onInbound);
  useEffect(() => {
    onInboundRef.current = onInbound;
  }, [onInbound]);
  const notifyRef = useRef(notifications.notify);
  useEffect(() => {
    notifyRef.current = notifications.notify;
  }, [notifications.notify]);

  // Presence/typing handlers routed through refs so the SSE subscription stays referentially stable.
  const onPresenceRef = useRef(onPresenceEvent);
  useEffect(() => {
    onPresenceRef.current = onPresenceEvent;
  }, [onPresenceEvent]);
  const onTypingRef = useRef(onTypingEvent);
  useEffect(() => {
    onTypingRef.current = onTypingEvent;
  }, [onTypingEvent]);

  // The open thread parent id, read by the (long-lived) SSE handler to gate live thread-reply routing.
  const openThreadParentIdRef = useRef<string | null>(openThreadParent?.id ?? null);
  // The open thread's conversation id, read by the close-on-navigation effect so opening a thread in
  // ANOTHER conversation (from the Threads view) survives the follow-up `activeId` change.
  const openThreadParentConvRef = useRef<string | null>(openThreadParent?.conversationId ?? null);
  useEffect(() => {
    openThreadParentIdRef.current = openThreadParent?.id ?? null;
    openThreadParentConvRef.current = openThreadParent?.conversationId ?? null;
  }, [openThreadParent]);

  // Mark the active conversation read whenever it changes: zero its unread/mention pills locally and
  // persist the read cursor (§3.4). The server already marks-read on load (markActiveRead no-ops when
  // nothing is unread); inbound activity while the conversation is focused is handled by `onInbound`.
  useEffect(() => {
    if (activeId) markActiveRead(activeId);
  }, [activeId, markActiveRead]);

  const toVM = useCallback(
    (msg: StreamMessage): MessageVM => ({
      id: msg.id,
      conversationId: msg.conversationId,
      senderEmail: msg.senderEmail,
      senderName: nameByEmail.get(msg.senderEmail.toLowerCase()) ?? msg.senderEmail,
      body: msg.body,
      format: msg.format ?? 'text',
      createdAt: msg.createdAt,
      mine: msg.senderEmail.toLowerCase() === me.email.toLowerCase(),
      reactions: aggregateReactions(msg.reactions, me.email),
      editedAt: msg.editedAt ?? null,
      deletedAt: msg.deletedAt ?? null,
      threadParentId: msg.threadParentId ?? null,
      replyCount: msg.replyCount ?? 0,
      mentions: msg.mentions ?? [],
      // A live inbound forward carries its snapshot in the stream payload; resolve the sender name so
      // the "Forwarded from" card renders without a refresh. A freshly created message is never pinned.
      forwardedFrom: msg.forwardedFrom
        ? {
            messageId: msg.forwardedFrom.messageId,
            conversationId: msg.forwardedFrom.conversationId,
            senderEmail: msg.forwardedFrom.senderEmail,
            senderName:
              nameByEmail.get(msg.forwardedFrom.senderEmail.toLowerCase()) ??
              msg.forwardedFrom.senderEmail,
          }
        : null,
      // Build serve URLs from the message + attachment ids (the blob key never crosses the wire).
      ...(msg.attachments && msg.attachments.length > 0
        ? {
            attachments: msg.attachments.map((a) => {
              const url = `/api/chats/attachments/${msg.id}/${a.id}`;
              return {
                id: a.id,
                filename: a.filename,
                contentType: a.contentType,
                size: a.size,
                kind: a.kind ?? 'file',
                url,
                downloadUrl: `${url}?download=1`,
                ...(a.width ? { width: a.width } : {}),
                ...(a.height ? { height: a.height } : {}),
                ...(a.durationMs ? { durationMs: a.durationMs } : {}),
                ...(a.waveform ? { waveform: a.waveform } : {}),
              };
            }),
          }
        : {}),
    }),
    [me.email, nameByEmail],
  );

  // Stable realtime handlers (do not depend on activeId directly — read it via the ref).
  const handlers = useMemo<ChatSocketHandlers>(
    () => ({
      onMessageCreated: (msg) => {
        // Update sidebar unread/mention counts and consider a desktop notification for EVERY inbound
        // message (the hooks internally ignore the active/own/muted cases). Done before the
        // active-conversation gate below, which only governs the in-thread append.
        onInboundRef.current(msg);
        notifyRef.current(msg);
        // Stage 2: an inbound huddle ring (the 🎧 invite message with an auto-join link) raises the
        // live ringing banner — on top of the desktop notification the line above already fired.
        if (msg.senderEmail.toLowerCase() !== me.email.toLowerCase()) {
          const ring = parseHuddleRing(msg.body);
          if (ring) {
            setRingInvite({ from: msg.senderEmail, conversationId: ring.conversationId });
          }
        }
        // Threaded replies never enter the main (top-level-only) message list. Route a reply for the
        // OPEN thread to the panel; otherwise the parent's replyCount will refresh via revalidation.
        if (msg.threadParentId) {
          if (msg.threadParentId === openThreadParentIdRef.current) {
            setLiveThreadReply(toVM(msg));
          }
          return;
        }
        if (msg.conversationId !== activeIdRef.current) return;
        setThread((prev) => {
          if (prev.some((m) => m.id === msg.id)) return prev; // already have the real row
          // Reconcile the sender's own optimistic row (temp id) with the server echo so it doesn't
          // render twice — replace the matching optimistic line in place instead of appending.
          if (msg.senderEmail.toLowerCase() === me.email.toLowerCase()) {
            const optIdx = prev.findIndex(
              (m) =>
                m.id.startsWith('optimistic:') &&
                m.conversationId === msg.conversationId &&
                m.body === msg.body,
            );
            if (optIdx !== -1) {
              const next = prev.slice();
              next[optIdx] = toVM(msg);
              return next;
            }
          }
          return [...prev, toVM(msg)];
        });
      },
      onMessageUpdated: (msg) => {
        if (msg.conversationId !== activeIdRef.current) return;
        setThread((prev) => prev.map((m) => (m.id === msg.id ? toVM(msg) : m)));
      },
      onMessageDeleted: (msg) => {
        if (msg.conversationId !== activeIdRef.current) return;
        setThread((prev) => prev.map((m) => (m.id === msg.id ? toVM(msg) : m)));
      },
      onReactionUpdated: (msg) => {
        if (msg.conversationId !== activeIdRef.current) return;
        setThread((prev) =>
          prev.map((m) =>
            m.id === msg.id ? { ...m, reactions: aggregateReactions(msg.reactions, me.email) } : m,
          ),
        );
      },
      onConversationUpdated: () => {
        // Sidebar/header metadata (name, topic, membership, visibility) is server-rendered; refresh.
        router.refresh();
      },
      onConversationDeleted: (conversationId) => {
        // An admin deleted this channel for everyone. If it's the one I'm viewing, leave it; then
        // refresh so the server re-renders the sidebar without it.
        if (conversationId === activeIdRef.current) router.push('/mail/chats');
        else router.refresh();
      },
      onTyping: (typing) => onTypingRef.current(typing),
      onPresence: (presence) => onPresenceRef.current(presence),
    }),
    [toVM, me.email, router],
  );

  useChatSocket(handlers);

  const selectConversation = useCallback(
    (id: string) => {
      setShowThreads(false);
      if (id === activeId) return;
      router.push(`/mail/chats?c=${encodeURIComponent(id)}`);
    },
    [router, activeId],
  );

  const active = useMemo(
    () => conversations.find((c) => c.id === activeId) ?? null,
    [conversations, activeId],
  );

  // People the composer's "@" menu offers (WhatsApp-style): a DM offers the peer; a private channel
  // offers its explicit members; a public channel offers the whole workspace roster (its audience).
  // Always excludes the signed-in user; names resolve through the same map live messages use.
  const mentionPeople = useMemo(() => {
    if (!active) return [];
    const meNorm = me.email.toLowerCase();
    if (active.kind === 'dm') {
      return active.peerEmail ? [{ email: active.peerEmail, name: nameFor(active.peerEmail) }] : [];
    }
    if (active.visibility === 'private' && active.memberEmails.length > 0) {
      return active.memberEmails
        .filter((email) => email.toLowerCase() !== meNorm)
        .map((email) => ({ email, name: nameFor(email) }))
        .sort((a, b) => a.name.localeCompare(b.name));
    }
    return orgUsers;
  }, [active, me.email, nameFor, orgUsers]);

  const onToggleStar = useCallback(
    async (conversation: ConversationVM) => {
      // Fire-and-refresh: per-user state is server-rendered, so re-fetch after toggling.
      const result = await setStarredAction(conversation.id, !conversation.starred);
      if (result.ok) router.refresh();
    },
    [router],
  );

  // "Delete chat for me": hide the conversation from my sidebar (per-user). If it's the one I'm
  // viewing, navigate away; either way refresh so the server re-renders without it.
  const onHideConversation = useCallback(
    async (conversationId: string) => {
      const result = await setConversationHidden(conversationId, true);
      if (!result.ok) return;
      if (conversationId === activeIdRef.current) router.push('/mail/chats');
      else router.refresh();
    },
    [router],
  );

  // Admin "Delete channel": hard-delete for everyone. The realtime `conversation.deleted` also fires
  // for me (I'm a member), but navigate away immediately for a snappy result rather than waiting.
  const onDeleteChannel = useCallback(
    async (conversationId: string) => {
      const result = await deleteChannelAction(conversationId);
      if (!result.ok) return { ok: false, message: result.message };
      if (conversationId === activeIdRef.current) router.push('/mail/chats');
      else router.refresh();
      return { ok: true };
    },
    [router],
  );

  // Move a conversation into a custom section (or back to the default group with `null`), then
  // re-fetch so the server re-renders the sidebar groups. Mirrors how star/mute are wired.
  const onMoveToSection = useCallback(
    async (conversationId: string, sectionId: string | null) => {
      const result = await moveConversationToSectionAction(conversationId, sectionId);
      if (result.ok) router.refresh();
    },
    [router],
  );

  // Toggle a custom section's collapsed flag (persisted per-user), then re-fetch the sidebar.
  const onToggleSectionCollapsed = useCallback(
    async (section: SidebarSectionVM) => {
      const result = await setSectionCollapsedAction(section.id, !section.collapsed);
      if (result.ok) router.refresh();
    },
    [router],
  );

  const send = useCallback(
    async (
      body: string,
      opts?: {
        format?: 'text' | 'markdown';
        attachments?: AttachmentDraftRef[];
        calendarMention?: CalendarMentionRef;
      },
    ) => {
      if (!activeId) return;
      const trimmed = body.trim();
      const hasAttachments = (opts?.attachments?.length ?? 0) > 0;
      if (!trimmed && !hasAttachments) return;
      // Optimistic echo only for a text body. For a formatted send, compute the SAME sanitized HTML the
      // server will store so the echo reconciles by matching sender + body in place (compares
      // `m.body === msg.body`) instead of duplicating. An attachment-only send has no serve URL until it
      // is persisted, so it renders from the server echo (which carries the per-attachment ids).
      let optimisticId: string | null = null;
      if (trimmed) {
        const isMarkdown = opts?.format === 'markdown';
        const storedBody = isMarkdown ? sanitizeEmailHtml(chatMarkdownToHtml(trimmed)) : trimmed;
        const optimistic: MessageVM = {
          id: `optimistic:${Date.now()}:${Math.random().toString(36).slice(2)}`,
          conversationId: activeId,
          senderEmail: me.email,
          senderName: me.name,
          body: storedBody,
          format: isMarkdown ? 'html' : 'text',
          createdAt: new Date().toISOString(),
          mine: true,
          reactions: [],
        };
        optimisticId = optimistic.id;
        setThread((prev) => [...prev, optimistic]);
      }
      // Sending ends the typing run immediately so peers don't see a stale "is typing" line.
      stopLocalTyping();
      const result = await sendChatMessage(activeId, trimmed, opts);
      if (!result.ok && optimisticId) {
        const failedId = optimisticId;
        setThread((prev) => prev.filter((m) => m.id !== failedId));
      }
    },
    [activeId, me.email, me.name, stopLocalTyping],
  );

  const onReact = useCallback(
    async (messageId: string, emoji: string) => {
      if (!activeId) return;
      const target = thread.find((m) => m.id === messageId);
      const alreadyMine = target?.reactions.some((r) => r.emoji === emoji && r.mine) ?? false;
      // Optimistically toggle the local reaction.
      setThread((prev) =>
        prev.map((m) =>
          m.id === messageId
            ? { ...m, reactions: toggleReaction(m.reactions, emoji, alreadyMine) }
            : m,
        ),
      );
      const result = alreadyMine
        ? await removeReaction(activeId, messageId, emoji)
        : await addReaction(activeId, messageId, emoji);
      if (!result.ok) router.refresh();
    },
    [activeId, thread, router],
  );

  const onEdit = useCallback(
    async (messageId: string, body: string, opts?: { format?: 'text' | 'markdown' }) => {
      const trimmed = body.trim();
      if (!trimmed) return;
      // The editing row tells us whether it held markdown (a formatted message) so we re-derive the
      // SAME sanitized HTML for the optimistic row and format the edit server-side too — a plain
      // message stays plain. This keeps formatting round-trip safe (no raw markup leak on edit) and
      // works for thread replies (which never appear in `thread`) since the row carries its own format.
      const isMarkdown = opts?.format === 'markdown';
      const optimisticBody = isMarkdown ? sanitizeEmailHtml(chatMarkdownToHtml(trimmed)) : trimmed;
      setThread((prev) =>
        prev.map((m) =>
          m.id === messageId
            ? {
                ...m,
                body: optimisticBody,
                format: isMarkdown ? 'html' : 'text',
                editedAt: new Date().toISOString(),
              }
            : m,
        ),
      );
      const result = await editMessage(messageId, trimmed, opts);
      if (!result.ok) router.refresh();
    },
    [router],
  );

  const onDelete = useCallback(
    async (messageId: string) => {
      setThread((prev) =>
        prev.map((m) =>
          m.id === messageId ? { ...m, body: '', deletedAt: new Date().toISOString() } : m,
        ),
      );
      const result = await deleteMessage(messageId);
      if (!result.ok) router.refresh();
    },
    [router],
  );

  // Pin/unpin a message to its conversation (§4.1). Optimistically flip the row's `pinned` flag, then
  // persist; a failure refreshes to reconcile. The header pin count re-renders after `router.refresh`
  // (server-rendered from the conversation VM) on the conversation.updated event / revalidation.
  const onPin = useCallback(
    async (messageId: string) => {
      if (!activeId) return;
      setThread((prev) => prev.map((m) => (m.id === messageId ? { ...m, pinned: true } : m)));
      const result = await pinMessageAction(activeId, messageId);
      if (result.ok) router.refresh();
      else setThread((prev) => prev.map((m) => (m.id === messageId ? { ...m, pinned: false } : m)));
    },
    [activeId, router],
  );

  const onUnpin = useCallback(
    async (messageId: string) => {
      if (!activeId) return;
      setThread((prev) => prev.map((m) => (m.id === messageId ? { ...m, pinned: false } : m)));
      const result = await unpinMessageAction(activeId, messageId);
      if (result.ok) router.refresh();
      else setThread((prev) => prev.map((m) => (m.id === messageId ? { ...m, pinned: true } : m)));
    },
    [activeId, router],
  );

  // The message pending forwarding (§4.2); non-null opens the forward dialog.
  const [forwardTarget, setForwardTarget] = useState<MessageVM | null>(null);
  const onForward = useCallback((message: MessageVM) => setForwardTarget(message), []);

  // Destinations offered in the forward dialog: every channel/DM the signed-in user can see.
  const forwardTargets = useMemo<ForwardTargetVM[]>(
    () => conversations.map((c) => ({ id: c.id, kind: c.kind, title: c.title })),
    [conversations],
  );

  const doForward = useCallback(
    async (messageId: string, targetConversationId: string, note: string) => {
      const result = await forwardMessageAction(messageId, targetConversationId, note || undefined);
      if (result.ok) {
        // Navigate to the destination so the forwarder sees the new card (Slack behaviour).
        router.push(`/mail/chats?c=${encodeURIComponent(targetConversationId)}`);
      }
      return result;
    },
    [router],
  );

  // Jump to a pinned message: scroll its row (id `msg-<id>`) into view. The row is already server-
  // rendered in the active timeline, so this is a pure DOM scroll — no fetch.
  const onJumpToMessage = useCallback((messageId: string) => {
    const el = document.getElementById(`msg-${messageId}`);
    el?.scrollIntoView({ block: 'center', behavior: 'smooth' });
  }, []);

  // Open the right-docked thread panel for a message in the CURRENT conversation. Resolves the full
  // parent VM from the loaded thread; the panel fetches the replies itself.
  const onOpenThread = useCallback(
    (messageId: string) => {
      const parent = thread.find((m) => m.id === messageId);
      if (!parent) return;
      setLiveThreadReply(null);
      setOpenThreadParent(parent);
    },
    [thread],
  );

  // Open a thread from the Threads VIEW: build a lightweight parent VM from the summary, close the
  // Threads view, route to the host conversation, and open the panel. The panel fetches the replies.
  const openThreadFromSummary = useCallback(
    (summary: ThreadSummaryVM) => {
      const parent: MessageVM = {
        id: summary.parentId,
        conversationId: summary.conversationId,
        senderEmail: '',
        senderName: summary.senderName,
        body: summary.snippet,
        createdAt: summary.lastReplyAt,
        mine: false,
        reactions: [],
        replyCount: summary.replyCount,
        lastReplyAt: summary.lastReplyAt,
      };
      setShowThreads(false);
      setLiveThreadReply(null);
      setOpenThreadParent(parent);
      if (summary.conversationId !== activeId) {
        router.push(`/mail/chats?c=${encodeURIComponent(summary.conversationId)}`);
      }
    },
    [router, activeId],
  );

  const closeThreadPanel = useCallback(() => {
    setOpenThreadParent(null);
    setLiveThreadReply(null);
  }, []);

  // Close the thread panel when the active conversation changes AWAY from the open thread's room.
  // Guarded via the ref so opening a thread from the Threads view (which routes to that thread's
  // conversation) doesn't immediately self-close when `activeId` catches up to the new room.
  useEffect(() => {
    if (openThreadParentIdRef.current && openThreadParentConvRef.current === activeId) return;
    setOpenThreadParent(null);
    setLiveThreadReply(null);
  }, [activeId]);

  // Huddle (§5.5): the shell owns the mounted <HuddleDock>. `huddleTicket` is null until the user
  // starts/joins a huddle in the active conversation; `mintHuddleTicket` gates on canSee server-side.
  // Starting a huddle is scoped to the active room; a room switch drops the dock so the ticket never
  // "follows" the user into another conversation.
  const [huddleTicket, setHuddleTicket] = useState<HuddleTicket | null>(null);
  const [huddleConvId, setHuddleConvId] = useState<string | null>(null);

  const startHuddle = useCallback(async () => {
    if (!activeId) return;
    const result = await mintHuddleTicket(activeId);
    if (result.ok && result.ticket) {
      setHuddleConvId(activeId);
      setHuddleTicket(result.ticket);
    }
  }, [activeId]);

  const closeHuddle = useCallback(() => {
    setHuddleTicket(null);
    setHuddleConvId(null);
  }, []);

  // The huddle is a FLOATING widget that PERSISTS across conversation navigation (Slack-style) — it is
  // dropped only when the user leaves the call (or starts a huddle in another conversation, which
  // replaces the ticket). The active huddle's conversation (for the dock's info label + Copy link) is
  // resolved here.
  const huddleConversation = useMemo(
    () => conversations.find((c) => c.id === huddleConvId) ?? null,
    [conversations, huddleConvId],
  );

  // Deep-link auto-join (Stage 2): `?huddle=1` joins the active conversation's huddle once on arrival
  // — the ring message's "Join huddle" link and the dock's Copy link both land here. Ref-guarded so a
  // re-render never re-joins; the guard resets when the param drops (normal navigation clears it).
  const autoJoinedRef = useRef(false);
  useEffect(() => {
    if (!autoJoinHuddle) {
      autoJoinedRef.current = false;
      return;
    }
    if (!activeId || autoJoinedRef.current || huddleConvId === activeId) return;
    autoJoinedRef.current = true;
    void startHuddle();
  }, [autoJoinHuddle, activeId, huddleConvId, startHuddle]);

  // A live inbound ring (🎧 invite message) — shows the ringing banner until joined/dismissed/expired.
  const [ringInvite, setRingInvite] = useState<{ from: string; conversationId: string } | null>(
    null,
  );
  useEffect(() => {
    if (!ringInvite) return;
    const id = window.setTimeout(() => setRingInvite(null), 45_000);
    return () => window.clearTimeout(id);
  }, [ringInvite]);

  const joinRing = useCallback(() => {
    if (!ringInvite) return;
    const target = ringInvite.conversationId;
    setRingInvite(null);
    // Already viewing that conversation → join directly; otherwise deep-link (which auto-joins).
    if (target === activeId) void startHuddle();
    else router.push(huddleJoinUrl(target));
  }, [ringInvite, activeId, startHuddle, router]);

  const composerPlaceholder = active
    ? active.kind === 'channel'
      ? `Message #${active.title}`
      : `Message ${active.title}`
    : 'Message';

  return (
    <div className="flex h-full flex-col bg-background">
      {/* The "Chats" page title lives in the app top bar (see MailShell/AppTopbar), so the whole
          height here belongs to the sidebar + conversation. */}
      <div className="grid min-h-0 flex-1 md:grid-cols-[16rem_1fr]">
        <WorkspaceSidebar
          conversations={conversations}
          sections={sections}
          activeId={showThreads ? null : activeId}
          orgUsers={orgUsers}
          unread={unread}
          mentions={mentions}
          isOnline={isOnline}
          threadsActive={showThreads}
          onOpenThreads={() => {
            setOpenThreadParent(null);
            setShowThreads(true);
          }}
          onSelect={selectConversation}
          onToggleStar={(c) => void onToggleStar(c)}
          onMoveToSection={(id, sectionId) => void onMoveToSection(id, sectionId)}
          onToggleSectionCollapsed={(s) => void onToggleSectionCollapsed(s)}
          onHideConversation={(id) => void onHideConversation(id)}
          onDeleteChannel={onDeleteChannel}
        />

        {/* Center + optional right thread panel. On wide screens the panel is a 3rd column; on narrow
            screens it overlays. */}
        <div
          className={openThreadParent ? 'grid min-h-0 md:grid-cols-[1fr_24rem]' : 'grid min-h-0'}
        >
          {showThreads ? (
            <ThreadsView onOpenThread={openThreadFromSummary} />
          ) : active ? (
            <section aria-label={`Conversation: ${active.title}`} className="flex min-h-0 flex-col">
              <ChannelHeader
                conversation={active}
                orgUsers={orgUsers}
                notifyPermission={notifications.permission}
                canRequestNotifyPermission={notifications.canRequest}
                onRequestNotifyPermission={() => void notifications.requestPermission()}
                peerOnline={
                  active.kind === 'dm' && active.peerEmail ? isOnline(active.peerEmail) : undefined
                }
                onJumpToMessage={onJumpToMessage}
                huddleActive={huddleConvId !== active.id && activeHuddle?.huddleId != null}
                huddleParticipantCount={activeHuddle?.participantCount ?? 0}
                onStartHuddle={() => void startHuddle()}
              />
              {/* The huddle is a FLOATING widget (mounted once at the shell root, below), so the chat
                  body simply fills the conversation area. */}
              <div className="flex min-h-0 flex-1 flex-col">
                <BookmarksBar conversationId={active.id} bookmarks={active.bookmarks ?? []} />
                <div className="min-h-0 flex-1 overflow-auto px-4 py-5 md:px-6 scrollbar-soft">
                  <ChannelIntro
                    conversation={active}
                    creatorName={active.createdBy ? nameFor(active.createdBy) : undefined}
                  />
                  {thread.length > 0 && (
                    <MessageList
                      messages={thread}
                      me={{ email: me.email, name: me.name }}
                      isOnline={isOnline}
                      onReact={(id, emoji) => void onReact(id, emoji)}
                      onEdit={(id, body, opts) => void onEdit(id, body, opts)}
                      onDelete={(id) => void onDelete(id)}
                      onOpenThread={onOpenThread}
                      onPin={(id) => void onPin(id)}
                      onUnpin={(id) => void onUnpin(id)}
                      onForward={onForward}
                    />
                  )}
                </div>
                {typingLabel && (
                  <p
                    aria-live="polite"
                    className="px-4 pt-1 text-xs italic text-muted-foreground md:px-6"
                  >
                    {typingLabel}
                  </p>
                )}
                <div className="border-t border-border p-3 md:p-4">
                  <Composer
                    placeholder={composerPlaceholder}
                    conversationId={activeId ?? ''}
                    mentionPeople={mentionPeople}
                    onSend={(body, opts) => void send(body, opts)}
                    onInput={onLocalInput}
                  />
                </div>
              </div>
            </section>
          ) : (
            <EmptyPane />
          )}

          {openThreadParent && (
            <ThreadPanel
              parent={openThreadParent}
              me={{ email: me.email, name: me.name }}
              liveReply={liveThreadReply}
              mentionPeople={mentionPeople}
              onClose={closeThreadPanel}
              onReact={(id, emoji) => void onReact(id, emoji)}
              onEdit={(id, body, opts) => void onEdit(id, body, opts)}
              onDelete={(id) => void onDelete(id)}
            />
          )}
        </div>
      </div>

      {/* The floating huddle widget — mounted ONCE at the shell root so it persists across conversation
          navigation (Slack-style mini widget). Gated on the ticket; it closes itself on leave/end. */}
      {huddleTicket && (
        <HuddleDock
          myEmail={me.email}
          ticket={huddleTicket}
          onClose={closeHuddle}
          conversationId={huddleConvId ?? undefined}
          conversationTitle={huddleConversation?.title}
          conversationKind={huddleConversation?.kind}
          orgUsers={orgUsers}
        />
      )}

      {/* Live ringing banner (Stage 2): someone rang you into a huddle. Hidden while already in that
          huddle; auto-expires after 45s (a missed ring still sits in the DM as the invite message). */}
      {ringInvite && huddleConvId !== ringInvite.conversationId && (
        <div
          role="alert"
          className="fixed right-4 top-4 z-[60] flex max-w-sm items-center gap-3 rounded-2xl border border-border bg-card px-4 py-3 shadow-xl"
        >
          <span className="flex size-9 shrink-0 items-center justify-center rounded-full bg-emerald-500/15 text-emerald-600">
            <Headphones className="size-4 animate-pulse" aria-hidden="true" />
          </span>
          <p className="min-w-0 flex-1 text-sm font-medium">
            {nameFor(ringInvite.from)} is inviting you to a huddle
          </p>
          <Button type="button" size="sm" onClick={joinRing}>
            Join
          </Button>
          <Button type="button" variant="outline" size="sm" onClick={() => setRingInvite(null)}>
            Dismiss
          </Button>
        </div>
      )}

      <ForwardMessageModal
        open={forwardTarget !== null}
        onOpenChange={(next) => {
          if (!next) setForwardTarget(null);
        }}
        message={forwardTarget}
        targets={forwardTargets}
        onForward={doForward}
      />
    </div>
  );
}

/** Pure optimistic toggle of `emoji` for the signed-in user in a display reactions array. */
function toggleReaction(
  reactions: { emoji: string; count: number; mine: boolean }[],
  emoji: string,
  wasMine: boolean,
): { emoji: string; count: number; mine: boolean }[] {
  const existing = reactions.find((r) => r.emoji === emoji);
  if (!existing) {
    return wasMine ? reactions : [...reactions, { emoji, count: 1, mine: true }];
  }
  const nextCount = existing.count + (wasMine ? -1 : 1);
  if (nextCount <= 0) return reactions.filter((r) => r.emoji !== emoji);
  return reactions.map((r) => (r.emoji === emoji ? { ...r, count: nextCount, mine: !wasMine } : r));
}

function EmptyPane() {
  return (
    <section
      aria-label="No conversation selected"
      className="flex min-h-0 flex-col items-center justify-center gap-1 p-8 text-center"
    >
      <p className="text-sm font-medium">No conversations yet</p>
      <p className="text-sm text-muted-foreground">
        Create a channel or start a direct message to begin.
      </p>
    </section>
  );
}
