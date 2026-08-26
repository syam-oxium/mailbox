/**
 * Single source of truth for the message-thread view models and the public component prop types.
 * The sibling chat shell (`chats-view.tsx`) imports `MessageVM`, `MessageList`, and `Composer`
 * from this directory, so the shapes declared here are the contract between the two.
 *
 * All timestamps are serialized ISO strings computed on the server, so there is no client-side
 * locale/timezone recomputation and therefore no hydration mismatch.
 */

// Type-only imports (erased) — the composer emits these refs and event attachments carry a parsed
// invitation; no server code (node:fs via the calendar-invite module) enters the client bundle.
import type { AttachmentDraftRef } from '@app/lib/chat-attachments';
import type { CalendarInviteVM } from '@app/lib/calendar-invite';

/** One reaction summary on a message: an emoji, how many people reacted, and whether *I* did. */
export interface ReactionVM {
  emoji: string;
  count: number;
  /** True when the signed-in user is among the reactors (chip is highlighted + toggles off). */
  mine: boolean;
}

/**
 * A "forwarded from" attribution on a message (§4.2). A SNAPSHOT of the original's source so the quote
 * card renders even when the original is later edited/deleted, or the viewer cannot see the source.
 */
export interface ForwardedFromVM {
  messageId: string;
  conversationId: string;
  senderEmail: string;
  /** Friendly display name of the original sender, resolved server-side. */
  senderName: string;
}

/**
 * A message attachment as the client renders it (§ chat-attachments-whatsapp-plan). Mirrors the server
 * `AttachmentVM` in `view-models.ts`. The blob key is never present — bytes are fetched only through the
 * `canSee`-gated `url`. `kind` selects the renderer (image grid / audio-voice player / file card / event).
 */
export interface AttachmentVM {
  id: string;
  filename: string;
  contentType: string;
  size: number;
  kind: 'file' | 'image' | 'audio' | 'voice' | 'snippet' | 'canvas' | 'event';
  /** Serve URL for inline render / playback. */
  url: string;
  /** The same URL with `?download=1`. */
  downloadUrl: string;
  width?: number;
  height?: number;
  durationMs?: number;
  waveform?: number[];
  /** For a `kind:'event'` attachment: the parsed invitation (built server-side) driving the event card. */
  calendarInvite?: CalendarInviteVM;
}

/**
 * One message in the active thread, serialized (ISO timestamps) from the server. A superset of the
 * shell's original inline `MessageVM` — reactions, edit/delete tombstones, and thread metadata are
 * optional so a plain channel message (no reactions, not edited) is still a valid value.
 */
export interface MessageVM {
  id: string;
  conversationId: string;
  senderEmail: string;
  senderName: string;
  /** Plain text OR already-sanitized HTML, per {@link format}. */
  body: string;
  createdAt: string;
  /**
   * How `body` should be rendered. `undefined`/`'text'` => the legacy XSS-safe soft-renderer;
   * `'html'` => re-sanitize + `dangerouslySetInnerHTML`. Legacy rows have no `format` and render
   * exactly as before.
   */
  format?: 'text' | 'html';
  /** Whether the signed-in user sent this message (drives own-only edit/delete + alignment). */
  mine: boolean;
  /** Reaction chips to render below the body; empty array when none. */
  reactions: ReactionVM[];
  /** ISO timestamp of the last edit, or null/undefined when never edited. */
  editedAt?: string | null;
  /** ISO timestamp of deletion; when set the body is replaced by a muted tombstone. */
  deletedAt?: string | null;
  /** Parent message id when this message is a threaded reply; null/undefined for top-level. */
  threadParentId?: string | null;
  /** Number of replies in this message's thread (rendered as a "N replies" affordance). */
  replyCount?: number;
  /** ISO timestamp of the most recent reply, shown as "Last reply <time>" on the affordance. */
  lastReplyAt?: string | null;
  /** Emails @-mentioned in the body, used to emphasise mentions when rendering. */
  mentions?: string[];
  /** Whether this message is pinned to its conversation (§4.1); toggles the Pin/Unpin control. */
  pinned?: boolean;
  /** Present when this message was forwarded from another (§4.2); renders the quote card + attribution. */
  forwardedFrom?: ForwardedFromVM | null;
  /** Files/images/audio/voice/event attachments, rendered below the body (§ chat-attachments plan). */
  attachments?: AttachmentVM[];
}

/** The signed-in user, passed down so rows can label/align "my" messages. */
export interface ThreadMe {
  email: string;
  name: string;
}

/** Props for {@link MessageList} — the scrollable, sender-grouped thread. */
export interface MessageListProps {
  messages: MessageVM[];
  me: ThreadMe;
  /** Whether a given sender is online (§3.3): drives a presence dot on each row's header avatar. */
  isOnline?: (email: string) => boolean;
  onReact: (messageId: string, emoji: string) => void;
  /** `opts.format` echoes the edited row's format so a formatted message round-trips (see MessageRow). */
  onEdit: (messageId: string, body: string, opts?: { format?: ComposerFormat }) => void;
  onDelete: (messageId: string) => void;
  onOpenThread: (messageId: string) => void;
  /** Pin/unpin a message to its conversation (§4.1); the row toggles on the message's `pinned` flag. */
  onPin?: (messageId: string) => void;
  onUnpin?: (messageId: string) => void;
  /** Bubble a message up so the shell can open the forward dialog (§4.2). */
  onForward?: (message: MessageVM) => void;
}

/** A destination offered in the forward dialog (§4.2): a channel or DM the signed-in user can post to. */
export interface ForwardTargetVM {
  id: string;
  kind: 'channel' | 'dm';
  /** Display label (channel name without '#', or the DM peer's name). */
  title: string;
}

/**
 * How the composer wants its body stored/rendered. `'text'` (or omitted) is the legacy plain-text
 * path; `'markdown'` means the body carries the composer's inline marks (*bold*, _italic_, ~strike~,
 * `code`, [text](url)) which the server action transforms to sanitized HTML (§ rich-content plan D1).
 */
export type ComposerFormat = 'text' | 'markdown';

/** Props for {@link Composer} — the themed prompt-box textarea + formatting toolbar + send control. */
export interface ComposerProps {
  placeholder: string;
  disabled?: boolean;
  /**
   * The conversation this composer posts to — drives attachment uploads (each picked file / recorded
   * voice note is uploaded to `/api/chats/attachments` scoped to this conversation before send).
   */
  conversationId: string;
  /** Show the attach menu + voice recorder (default true). Thread replies pass false for now. */
  enableAttachments?: boolean;
  /**
   * Emit a message. The body is always a single string; `opts.format` tells the caller whether it is
   * plain text or carries the composer's inline marks (so the server can transform + store it as
   * sanitized HTML). `opts.attachments` are the signed upload refs for any files / voice notes attached
   * to this send (an empty body is allowed when there is at least one). Callers that ignore `opts` keep
   * sending plain text unchanged.
   */
  onSend: (
    body: string,
    opts?: { format?: ComposerFormat; attachments?: AttachmentDraftRef[] },
  ) => void;
  /**
   * Called on every keystroke that leaves non-empty content, for the typing indicator (§3.3). The
   * parent debounces (see `useTyping`), so this may fire freely. Optional.
   */
  onInput?: () => void;
}
