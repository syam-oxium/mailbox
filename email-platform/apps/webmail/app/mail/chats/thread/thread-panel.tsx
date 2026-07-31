'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { Button, chatMarkdownToHtml, sanitizeEmailHtml } from '@email-platform/ui';
import { X } from 'lucide-react';
import { listThreadAction, replyInThread } from '../actions';
import { MessageRow } from './message-row';
import { Composer } from './composer';
import type { MessageVM, ThreadMe } from './types';

export interface ThreadPanelProps {
  /** The parent message whose thread this panel shows; null when the panel is closed. */
  parent: MessageVM | null;
  me: ThreadMe;
  onClose: () => void;
  /**
   * A live `message.created` reply for the OPEN thread, pushed by the shell's SSE handler when the
   * inbound message's `threadParentId` equals `parent.id`. Deduped here by message id. Optional —
   * when omitted the panel simply relies on its own fetch (still correct, just not live).
   */
  liveReply?: MessageVM | null;
  /** Reaction toggle on a thread message (reuses the shell's optimistic action). Optional. */
  onReact?: (messageId: string, emoji: string) => void;
  /** Edit a thread message (author-only, enforced server-side). Optional. `opts.format` round-trips
   * a formatted message so its edit re-transforms instead of leaking raw markup. */
  onEdit?: (messageId: string, body: string, opts?: { format?: 'text' | 'markdown' }) => void;
  /** Delete a thread message (author-only, enforced server-side). Optional. */
  onDelete?: (messageId: string) => void;
  /** People the reply composer's "@" menu offers (same list as the main composer). Optional. */
  mentionPeople?: { email: string; name: string }[];
}

const noop = () => {};

/**
 * The right-docked thread panel (§5 Phase 3). Opens when a message's thread is viewed (via the shell's
 * `onOpenThread`). Renders the PARENT message, a divider with the live reply count, the replies
 * (fetched on open via `listThreadAction`, oldest first), and a reply composer wired to
 * `replyInThread`. Live replies for the open parent are appended from `message.created` SSE events
 * (passed in as `liveReply`, deduped by id). A close (X) button dismisses it.
 *
 * Replies are optimistic: a send appends a temporary row immediately and rolls it back on failure;
 * the server echo (delivered as `liveReply`) reconciles the optimistic row in place by matching body.
 */
export function ThreadPanel({
  parent,
  me,
  onClose,
  liveReply,
  onReact = noop,
  onEdit = noop,
  onDelete = noop,
  mentionPeople = [],
}: ThreadPanelProps) {
  const [replies, setReplies] = useState<MessageVM[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const endRef = useRef<HTMLDivElement | null>(null);

  const parentId = parent?.id ?? null;
  const conversationId = parent?.conversationId ?? null;

  // Fetch the replies whenever the open parent changes. Guarded so a stale fetch (rapidly switching
  // threads) never overwrites the newer one.
  useEffect(() => {
    if (!parentId || !conversationId) {
      setReplies([]);
      return;
    }
    let cancelled = false;
    setLoading(true);
    setError(null);
    setReplies([]);
    void listThreadAction(parentId, conversationId)
      .then((result) => {
        if (cancelled) return;
        if (result.ok && result.replies) setReplies(result.replies);
        else setError(result.message ?? 'Could not load this thread.');
      })
      .catch(() => {
        if (!cancelled) setError('Could not load this thread.');
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [parentId, conversationId]);

  // Append a live reply (from SSE) for the open parent, deduping by id and reconciling the sender's
  // own optimistic row (temp id) so it doesn't render twice.
  useEffect(() => {
    if (!liveReply || liveReply.threadParentId !== parentId) return;
    setReplies((prev) => {
      if (prev.some((r) => r.id === liveReply.id)) return prev;
      if (liveReply.mine) {
        const optIdx = prev.findIndex(
          (r) => r.id.startsWith('optimistic:') && r.body === liveReply.body,
        );
        if (optIdx !== -1) {
          const next = prev.slice();
          next[optIdx] = liveReply;
          return next;
        }
      }
      return [...prev, liveReply];
    });
  }, [liveReply, parentId]);

  useEffect(() => {
    endRef.current?.scrollIntoView({ block: 'end' });
  }, [replies.length]);

  const sendReply = useCallback(
    async (body: string, opts?: { format?: 'text' | 'markdown' }) => {
      if (!parentId || !conversationId) return;
      const trimmed = body.trim();
      if (!trimmed) return;
      // Mirror the main composer: for a formatted reply, store the SAME sanitized HTML the server
      // will, so the optimistic row renders formatted and the server echo reconciles by body.
      const isMarkdown = opts?.format === 'markdown';
      const storedBody = isMarkdown ? sanitizeEmailHtml(chatMarkdownToHtml(trimmed)) : trimmed;
      const optimistic: MessageVM = {
        id: `optimistic:${Date.now()}:${Math.random().toString(36).slice(2)}`,
        conversationId,
        senderEmail: me.email,
        senderName: me.name,
        body: storedBody,
        format: isMarkdown ? 'html' : 'text',
        createdAt: new Date().toISOString(),
        mine: true,
        reactions: [],
        threadParentId: parentId,
      };
      setReplies((prev) => [...prev, optimistic]);
      const result = await replyInThread(parentId, trimmed, opts);
      if (!result.ok) {
        setReplies((prev) => prev.filter((r) => r.id !== optimistic.id));
      }
    },
    [parentId, conversationId, me.email, me.name],
  );

  if (!parent) return null;

  const replyCount = replies.length;

  return (
    <aside
      aria-label="Thread"
      className="flex min-h-0 w-full flex-col border-l border-border bg-card md:w-96"
    >
      <div className="flex items-center justify-between border-b border-border px-4 py-3">
        <p className="font-semibold">Thread</p>
        <Button
          type="button"
          size="icon"
          variant="ghost"
          aria-label="Close thread"
          className="size-7"
          onClick={onClose}
        >
          <X className="size-4" aria-hidden="true" />
        </Button>
      </div>

      <div className="min-h-0 flex-1 overflow-auto px-2 py-3 scrollbar-soft">
        {/* Parent message */}
        <MessageRow
          message={parent}
          showHeader
          onReact={(emoji) => onReact(parent.id, emoji)}
          onEdit={(body, opts) => onEdit(parent.id, body, opts)}
          onDelete={() => onDelete(parent.id)}
          onOpenThread={noop}
        />

        <div className="my-2 flex items-center gap-3 px-2">
          <span className="text-xs font-medium text-muted-foreground">
            {loading
              ? 'Loading replies…'
              : replyCount === 0
                ? 'No replies yet'
                : `${replyCount} ${replyCount === 1 ? 'reply' : 'replies'}`}
          </span>
          <span aria-hidden="true" className="h-px flex-1 bg-border" />
        </div>

        {error ? (
          <p role="alert" className="px-2 py-2 text-sm text-destructive">
            {error}
          </p>
        ) : (
          <ul aria-label="Thread replies" className="space-y-0.5">
            {replies.map((reply) => (
              <li key={reply.id}>
                <MessageRow
                  message={reply}
                  showHeader
                  onReact={(emoji) => onReact(reply.id, emoji)}
                  onEdit={(body, opts) => onEdit(reply.id, body, opts)}
                  onDelete={() => onDelete(reply.id)}
                  onOpenThread={noop}
                />
              </li>
            ))}
          </ul>
        )}
        <div ref={endRef} aria-hidden="true" />
      </div>

      <div className="border-t border-border p-3 md:p-4">
        <Composer
          placeholder="Reply…"
          conversationId={conversationId ?? ''}
          enableAttachments={false}
          // Replies go through replyInThread, which has no calendar-event path yet — hide the command
          // so a picked date is never silently dropped.
          enableCalendarMention={false}
          mentionPeople={mentionPeople}
          onSend={(body, opts) => void sendReply(body, opts)}
        />
      </div>
    </aside>
  );
}
