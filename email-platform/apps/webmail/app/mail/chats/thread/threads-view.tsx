'use client';

import { useEffect, useState } from 'react';
import { Hash, MessageSquare } from 'lucide-react';
import { formatListTime } from '@app/lib/ui-helpers';
import { listUserThreadsAction } from '../actions';
import type { ThreadSummaryVM } from '../view-models';

export interface ThreadsViewProps {
  /** Open a thread from a summary row — the shell routes this into the thread panel. */
  onOpenThread: (summary: ThreadSummaryVM) => void;
}

/**
 * The Threads center view (§5 Phase 3): a list of threads the signed-in user participates in —
 * authored, replied to, or was @-mentioned in — fetched once on mount via `listUserThreadsAction`.
 * Each row shows the host conversation, the parent author + snippet, the reply count and last-reply
 * time; clicking opens that thread in the panel. Deliberately simple; the server caps the list.
 */
export function ThreadsView({ onOpenThread }: ThreadsViewProps) {
  const [threads, setThreads] = useState<ThreadSummaryVM[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError(null);
    void listUserThreadsAction()
      .then((result) => {
        if (cancelled) return;
        if (result.ok && result.threads) setThreads(result.threads);
        else setError(result.message ?? 'Could not load threads.');
      })
      .catch(() => {
        if (!cancelled) setError('Could not load threads.');
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  return (
    <section aria-label="Threads" className="flex min-h-0 flex-col">
      <div className="flex items-center gap-2 border-b border-border px-4 py-3 md:px-6">
        <MessageSquare className="size-4 text-muted-foreground" aria-hidden="true" />
        <p className="font-semibold leading-tight">Threads</p>
      </div>

      <div className="min-h-0 flex-1 overflow-auto px-2 py-3 scrollbar-soft md:px-4">
        {loading ? (
          <p className="px-2 py-6 text-center text-sm text-muted-foreground">Loading threads…</p>
        ) : error ? (
          <p role="alert" className="px-2 py-6 text-center text-sm text-destructive">
            {error}
          </p>
        ) : threads.length === 0 ? (
          <p className="px-2 py-6 text-center text-sm text-muted-foreground">
            You haven’t joined any threads yet. Reply to a message to start following its thread.
          </p>
        ) : (
          <ul className="space-y-1">
            {threads.map((thread) => (
              <li key={thread.parentId}>
                <button
                  type="button"
                  onClick={() => onOpenThread(thread)}
                  className="flex w-full flex-col gap-1 rounded-md border border-border bg-card px-3 py-2.5 text-left transition-colors hover:bg-sidebar-accent/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  <span className="flex items-center gap-1.5 text-xs font-medium text-muted-foreground">
                    <Hash className="size-3.5" aria-hidden="true" />
                    <span className="truncate">{thread.conversationTitle}</span>
                  </span>
                  <span className="text-sm">
                    <span className="font-semibold">{thread.senderName}</span>{' '}
                    <span className="text-muted-foreground">{thread.snippet}</span>
                  </span>
                  <span className="flex items-center gap-1.5 text-xs font-medium text-primary">
                    <MessageSquare className="size-3.5" aria-hidden="true" />
                    {thread.replyCount} {thread.replyCount === 1 ? 'reply' : 'replies'}
                    <span className="font-normal text-muted-foreground">
                      · Last reply {formatListTime(thread.lastReplyAt)}
                    </span>
                  </span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>
    </section>
  );
}
