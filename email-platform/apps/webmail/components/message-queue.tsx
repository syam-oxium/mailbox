'use client';

import { Fragment, useRef, useState, useTransition, type KeyboardEvent } from 'react';
import { useRouter } from 'next/navigation';
import { cn } from '@email-platform/ui';
import { Star, Archive, Trash2, MailOpen, Paperclip } from 'lucide-react';
import {
  starThread,
  archiveThread,
  trashThread,
  markThreadReadByThread,
} from '@app/lib/mail-actions';
import { displayName, formatListTime, stripHtml, threadHref } from '@app/lib/ui-helpers';
import { Highlight } from '@app/components/highlight';

export interface ThreadSummary {
  threadId: string;
  subject: string;
  from: string;
  snippet: string;
  lastActivityAt: string;
  unread: boolean;
  starred: boolean;
  count: number;
  hasAttachment: boolean;
  /** Server-formatted time label; avoids client/server timezone hydration mismatch. */
  time?: string;
  /** Server-computed relative date bucket for list grouping (e.g. "Today", "Yesterday"). */
  group?: string;
}

/**
 * Accessible conversation list (Doc-2 UI-QUEUE). A single-tab-stop list with roving tabindex and
 * arrow/Home/End navigation; Enter/Space opens. Status is conveyed by text + icon, never colour
 * alone (UI-A11Y-031). Reflows to a single column at 320px.
 */
/** Serializable link target (server pages cannot pass a function to a client component). */
export interface QueueLinkMode {
  basePath: string;
  baseParams?: Record<string, string>;
}

export function MessageQueue({
  threads,
  emptyLabel,
  activeId,
  linkMode,
  highlight,
}: {
  threads: ThreadSummary[];
  emptyLabel: string;
  activeId?: string;
  linkMode?: QueueLinkMode;
  /** When set (search results), matches of this query are highlighted in subject + snippet. */
  highlight?: string;
}) {
  const router = useRouter();
  const [active, setActive] = useState(0);
  const [, startAction] = useTransition();
  const refs = useRef<Array<HTMLLIElement | null>>([]);

  const runAction = (fn: () => Promise<void>) =>
    startAction(async () => {
      await fn();
      router.refresh?.();
    });

  const hrefFor = (threadId: string): string => {
    if (!linkMode) return threadHref(threadId);
    const sp = new URLSearchParams(linkMode.baseParams ?? {});
    sp.set('thread', threadId);
    return `${linkMode.basePath}?${sp.toString()}`;
  };

  const open = (threadId: string) => {
    router.push(hrefFor(threadId));
    // Re-fetch the route tree (incl. the layout) so the sidebar's unread counts reflect
    // the just-read conversation. Optional-chained so isolated tests with a minimal router mock pass.
    router.refresh?.();
  };

  if (threads.length === 0) {
    return (
      <div className="flex flex-col items-center justify-center gap-2 px-8 py-16 text-center">
        <p className="text-sm text-muted-foreground">{emptyLabel}</p>
      </div>
    );
  }

  const focusRow = (i: number) => {
    const clamped = Math.max(0, Math.min(threads.length - 1, i));
    setActive(clamped);
    refs.current[clamped]?.focus();
  };

  const onKeyDown = (e: KeyboardEvent<HTMLLIElement>, i: number, threadId: string) => {
    switch (e.key) {
      case 'ArrowDown':
      case 'j':
        e.preventDefault();
        focusRow(i + 1);
        break;
      case 'ArrowUp':
      case 'k':
        e.preventDefault();
        focusRow(i - 1);
        break;
      case 'Home':
        e.preventDefault();
        focusRow(0);
        break;
      case 'End':
        e.preventDefault();
        focusRow(threads.length - 1);
        break;
      case 'Enter':
      case ' ':
        e.preventDefault();
        open(threadId);
        break;
      case 'e':
        e.preventDefault();
        runAction(() => archiveThread(threadId));
        break;
      case '#':
      case 'Delete':
        e.preventDefault();
        runAction(() => trashThread(threadId));
        break;
      case 's':
        e.preventDefault();
        runAction(() => starThread(threadId, !threads[i]?.starred));
        break;
    }
  };

  return (
    <ul role="list" aria-label="Conversations" className="flex flex-col gap-px p-1.5">
      {threads.map((t, i) => {
        const selected = activeId === t.threadId;
        const showHeader = Boolean(t.group) && t.group !== threads[i - 1]?.group;
        return (
          <Fragment key={t.threadId}>
            {showHeader && (
              <li
                role="presentation"
                className="px-3 pb-1 pt-3 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground first:pt-1"
              >
                {t.group}
              </li>
            )}
            <li
              ref={(el) => {
                refs.current[i] = el;
              }}
              tabIndex={i === active ? 0 : -1}
              aria-current={selected ? 'true' : undefined}
              aria-label={`${t.unread ? 'Unread. ' : ''}${t.subject || '(no subject)'} from ${displayName(t.from)}${t.count > 1 ? `. ${t.count} messages` : ''}${t.starred ? '. Starred' : ''}${t.hasAttachment ? '. Has attachment' : ''}.`}
              onKeyDown={(e) => onKeyDown(e, i, t.threadId)}
              onClick={() => open(t.threadId)}
              onFocus={() => setActive(i)}
              className={cn(
                'group relative flex cursor-pointer items-center gap-2 rounded-md px-2 py-1.5 outline-none transition-colors',
                'focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring',
                selected ? 'bg-accent' : 'hover:bg-accent/60',
              )}
            >
              {/* Unread dot */}
              <span className="flex w-2.5 shrink-0 justify-center" aria-hidden="true">
                {t.unread && <span className="size-2 rounded-full bg-primary" />}
              </span>

              {/* Sender + thread count */}
              <span
                className={cn(
                  'w-36 shrink-0 truncate text-[13px]',
                  t.unread ? 'font-semibold text-foreground' : 'text-foreground',
                )}
              >
                {displayName(t.from)}
                {t.count > 1 && <span className="ml-1 text-muted-foreground">{t.count}</span>}
              </span>

              {/* Subject + snippet (single line) */}
              <span className="min-w-0 flex-1 truncate text-[13px]">
                <span className={t.unread ? 'font-semibold text-foreground' : 'text-foreground'}>
                  {highlight ? (
                    <Highlight text={t.subject || '(no subject)'} query={highlight} />
                  ) : (
                    t.subject || '(no subject)'
                  )}
                </span>
                {stripHtml(t.snippet) && (
                  <span className="text-muted-foreground">
                    &nbsp;&nbsp;
                    {highlight ? (
                      <Highlight text={stripHtml(t.snippet)} query={highlight} />
                    ) : (
                      stripHtml(t.snippet)
                    )}
                  </span>
                )}
              </span>

              {/* Status is folded into the row aria-label above (an aria-label suppresses the
                  subtree, so these icons carry the visual signal and the label carries the text). */}
              {t.hasAttachment && (
                <span className="shrink-0 text-muted-foreground" aria-hidden="true">
                  <Paperclip className="size-3.5" />
                </span>
              )}

              {t.starred && (
                <span className="shrink-0 text-warning" aria-hidden="true">
                  <Star className="size-3.5 fill-current" />
                </span>
              )}

              <time
                className="w-16 shrink-0 text-right text-xs tabular-nums text-muted-foreground transition-opacity group-hover:opacity-0 group-focus-within:opacity-0"
                dateTime={t.lastActivityAt}
              >
                {t.time ?? formatListTime(t.lastActivityAt)}
              </time>

              {/* Hover quick-actions (mouse); keyboard users use s / e / # on the focused row. */}
              <div className="absolute right-1 top-1/2 hidden -translate-y-1/2 items-center gap-0.5 rounded-md border border-border bg-card p-0.5 shadow-soft group-hover:flex group-focus-within:flex">
                {(
                  [
                    {
                      label: t.starred ? 'Unstar' : 'Star',
                      icon: Star,
                      cls: t.starred
                        ? 'text-warning'
                        : 'text-muted-foreground hover:text-foreground',
                      run: () => starThread(t.threadId, !t.starred),
                    },
                    {
                      label: t.unread ? 'Mark read' : 'Mark unread',
                      icon: MailOpen,
                      cls: 'text-muted-foreground hover:text-foreground',
                      run: () => markThreadReadByThread(t.threadId, t.unread),
                    },
                    {
                      label: 'Archive',
                      icon: Archive,
                      cls: 'text-muted-foreground hover:text-foreground',
                      run: () => archiveThread(t.threadId),
                    },
                    {
                      label: 'Delete',
                      icon: Trash2,
                      cls: 'text-muted-foreground hover:text-destructive',
                      run: () => trashThread(t.threadId),
                    },
                  ] as const
                ).map(({ label, icon: Icon, cls, run }) => (
                  <button
                    key={label}
                    type="button"
                    tabIndex={-1}
                    aria-label={label}
                    title={label}
                    onClick={(e) => {
                      e.stopPropagation();
                      runAction(run);
                    }}
                    className={cn(
                      'flex size-7 items-center justify-center rounded-md transition-colors hover:bg-accent',
                      cls,
                    )}
                  >
                    <Icon
                      className={cn('size-4', label === 'Unstar' && 'fill-current')}
                      aria-hidden="true"
                    />
                  </button>
                ))}
              </div>
            </li>
          </Fragment>
        );
      })}
    </ul>
  );
}
