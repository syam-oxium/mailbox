/**
 * Serializable view-models passed from the Chats server page to the client shell. Everything here is
 * plain JSON (ISO strings, primitives) so it crosses the server→client boundary cleanly and never
 * re-computes locale/timezone on the client. Kept in a standalone module so both the server page and
 * the client components can import the types without pulling client code into the server bundle.
 */

// Type-only imports — erased at compile time, so they never pull server/runtime code (chat, node:fs
// via the calendar-invite module) into the client bundle. `CalendarInviteVM` is plain JSON.
import type { Attachment } from '@email-platform/chat';
import type { CalendarInviteVM } from '@app/lib/calendar-invite';

/** The signed-in user, resolved on the server. */
export interface ChatsMe {
  name: string;
  email: string;
}

/** A conversation row (channel or DM) with the sidebar/header metadata it needs to render. */
export interface ConversationVM {
  id: string;
  kind: 'channel' | 'dm';
  /** Display label: channel name (no leading '#'), or the DM peer's name. */
  title: string;
  /** Public/private for a channel; DMs are always 'private'. */
  visibility: 'public' | 'private';
  /** Channel topic (may be empty). */
  topic: string;
  /** Channel description (may be empty). */
  description: string;
  /** The other participant's email for a DM; '' for a channel. */
  peerEmail: string;
  /** Members of the channel (empty = whole workspace); the two peers for a DM. */
  memberEmails: string[];
  /** Number of explicit members (drives the header member count). */
  memberCount: number;
  /** Whether the signed-in user is an explicit member (drives Join affordance on public channels). */
  isMember: boolean;
  /** Normalized creator email; '' for the legacy #general seed. */
  createdBy: string;
  /**
   * Whether the signed-in user is this channel's ADMIN (its creator) and may hard-delete it. Always
   * false for DMs and for channels with no recorded creator (nothing to delete-for-everyone).
   */
  canDelete: boolean;
  /**
   * Whether the signed-in user has "deleted this chat for me" (per-user hide). The sidebar keeps a
   * hidden row out of view until it has unread activity or the user reopens it.
   */
  hidden: boolean;
  /** Whether the signed-in user has starred this conversation. */
  starred: boolean;
  /** Whether the signed-in user has muted this conversation (muted rows show no unread badge). */
  muted: boolean;
  /** Per-conversation notification preference for the signed-in user (defaults to 'all'). */
  notificationPref: 'all' | 'mentions' | 'none';
  /**
   * Count of messages after the signed-in user's read cursor from other senders (§3.4). Derived on
   * the server, maintained incrementally client-side from realtime events. 0 = fully read.
   */
  unread: number;
  /** Subset of `unread` that @-mentions the signed-in user (drives the accent count pill). */
  mentions: number;
  createdAt: string;
  /**
   * The custom sidebar section this conversation is filed under FOR THIS USER (Slack "Create
   * section"), or undefined for the default built-in group. A sectioned conversation renders ONLY
   * under its section, not in the default Channels/DMs group.
   */
  sectionId?: string;
  /**
   * Ids of messages pinned to this conversation (§4.1); drives the header pin count. Optional/absent =
   * none (the server page always supplies it; older callers/tests default to empty).
   */
  pinnedMessageIds?: string[];
  /** Conversation-scoped bookmark chips shown in the header bar (§4.3). Optional/absent = none. */
  bookmarks?: BookmarkVM[];
}

/** A conversation-scoped bookmark chip, serialized for the header bar (§4.3). */
export interface BookmarkVM {
  id: string;
  url: string;
  /** Display label; resolved to the URL/host fallback server-side so it is always present. */
  label: string;
}

/** A "forwarded from" attribution on a message (§4.2), serialized for the row's quote card. */
export interface ForwardedFromVM {
  messageId: string;
  conversationId: string;
  senderEmail: string;
  /** Friendly display name of the original sender, resolved server-side. */
  senderName: string;
}

/**
 * A custom, per-user sidebar section (Slack "Create section"), serialized for the client. Rendered as
 * a collapsible group after the built-in Channels/DMs; `collapsed` is persisted per-user.
 */
export interface SidebarSectionVM {
  id: string;
  name: string;
  collapsed: boolean;
  order: number;
}

/**
 * A message attachment, serialized for the client (§ chat-attachments-whatsapp-plan). The server-minted
 * blob key NEVER crosses this boundary — the client fetches bytes only through the `canSee`-gated serve
 * URL, so the store key is never exposed. `kind` drives which renderer the row uses.
 */
export interface AttachmentVM {
  id: string;
  filename: string;
  contentType: string;
  size: number;
  kind: 'file' | 'image' | 'audio' | 'voice' | 'snippet' | 'canvas' | 'event';
  /** Serve URL for inline render / playback: `/api/chats/attachments/<messageId>/<id>`. */
  url: string;
  /** The same URL with `?download=1` (forces attachment disposition). */
  downloadUrl: string;
  width?: number;
  height?: number;
  /** Audio/voice playback length in ms. */
  durationMs?: number;
  /** Voice: ~40–64 peak samples in 0..1 for the static waveform bar. */
  waveform?: number[];
  /**
   * For a `kind:'event'` attachment: the invitation parsed from the stored `.ics`, built server-side so
   * the row can render the rich event card + RSVP. Absent when the bytes don't parse (the row then falls
   * back to a file card). Plain JSON (ISO strings) so it crosses the server→client boundary cleanly.
   */
  calendarInvite?: CalendarInviteVM;
}

/**
 * Serialize one stored attachment to its client VM. The single source of truth for the serve URL, so
 * the upload route, serve route, and every VM mapper agree on the shape. The server-minted blob key is
 * NEVER included — the client fetches bytes only through the `canSee`-gated `url`.
 */
export function toAttachmentVM(messageId: string, a: Attachment): AttachmentVM {
  const url = `/api/chats/attachments/${messageId}/${a.id}`;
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
}

/** One message in the active thread, serialized (ISO timestamp) from the server. */
export interface MessageVM {
  id: string;
  conversationId: string;
  senderEmail: string;
  senderName: string;
  /** Plain text OR already-sanitized HTML, per {@link format}. */
  body: string;
  createdAt: string;
  /**
   * How `body` renders. `undefined`/`'text'` => the legacy soft-renderer; `'html'` => re-sanitized
   * HTML. Legacy rows carry no `format` and render exactly as before.
   */
  format?: 'text' | 'html';
  /** Whether the signed-in user sent this message. */
  mine: boolean;
  /** Aggregated reactions: emoji, total count, and whether the signed-in user is among the reactors. */
  reactions: { emoji: string; count: number; mine: boolean }[];
  editedAt?: string | null;
  deletedAt?: string | null;
  threadParentId?: string | null;
  replyCount?: number;
  lastReplyAt?: string | null;
  mentions?: string[];
  /** Whether this message is pinned to its conversation (§4.1); drives the Pin/Unpin toggle + label. */
  pinned?: boolean;
  /** Present when this message was created by forwarding another (§4.2); renders the quote card. */
  forwardedFrom?: ForwardedFromVM | null;
  /** Files/images/audio/voice/event attachments, rendered below the body (§ chat-attachments plan). */
  attachments?: AttachmentVM[];
}

/** An org user offered in the people-pickers (start a DM, add coworkers). */
export interface OrgUserVM {
  email: string;
  name: string;
}

/**
 * One row in the Threads view (§5 Phase 3): a thread parent the signed-in user participates in —
 * authored, replied to, or was @-mentioned in — with just enough to render a snippet + reply count
 * and open the thread panel. Serialized (ISO `lastReplyAt`) so the client never re-computes locale.
 */
export interface ThreadSummaryVM {
  /** The parent message id — opening this row opens the thread panel for it. */
  parentId: string;
  /** The conversation the thread lives in (needed to authorize + scope the panel + route). */
  conversationId: string;
  /** Display label for the host conversation (channel name, or the DM/channel kind fallback). */
  conversationTitle: string;
  conversationKind: 'channel' | 'dm';
  /** Friendly name of the parent message's author. */
  senderName: string;
  /** A short, plain-text preview of the parent message body. */
  snippet: string;
  /** Number of replies under the parent. */
  replyCount: number;
  /** ISO timestamp of the last reply (or the parent's own createdAt when not yet bumped). */
  lastReplyAt: string;
}
