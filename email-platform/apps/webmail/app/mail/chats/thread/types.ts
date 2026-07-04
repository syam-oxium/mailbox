/**
 * Single source of truth for the message-thread view models and the public component prop types.
 * The sibling chat shell (`chats-view.tsx`) imports `MessageVM`, `MessageList`, and `Composer`
 * from this directory, so the shapes declared here are the contract between the two.
 *
 * All timestamps are serialized ISO strings computed on the server, so there is no client-side
 * locale/timezone recomputation and therefore no hydration mismatch.
 */

/** One reaction summary on a message: an emoji, how many people reacted, and whether *I* did. */
export interface ReactionVM {
  emoji: string;
  count: number;
  /** True when the signed-in user is among the reactors (chip is highlighted + toggles off). */
  mine: boolean;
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
   * Emit a message. The body is always a single string; `opts.format` tells the caller whether it is
   * plain text or carries the composer's inline marks (so the server can transform + store it as
   * sanitized HTML). Existing callers that ignore `opts` keep sending plain text unchanged.
   */
  onSend: (body: string, opts?: { format?: ComposerFormat }) => void;
  /**
   * Called on every keystroke that leaves non-empty content, for the typing indicator (§3.3). The
   * parent debounces (see `useTyping`), so this may fire freely. Optional.
   */
  onInput?: () => void;
}
