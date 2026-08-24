import { isSystemFolder, resolveSignature } from '@email-platform/mailbox';
import { notFound } from 'next/navigation';
import { cn } from '@email-platform/ui';
import {
  Inbox,
  Star,
  Clock,
  Send,
  FileText,
  ShieldAlert,
  Trash2,
  Archive,
  Search as SearchIcon,
} from 'lucide-react';
import { platform } from '@app/lib/platform';
import { MessageQueue, type ThreadSummary } from '@app/components/message-queue';
import { ThreadView } from '@app/components/thread-view';
import { ListSort } from '@app/components/list-sort';
import { ListFilters } from '@app/components/list-filters';
import { ListRefresh } from '@app/components/list-refresh';
import { formatListTime, formatFullTime, dateGroup } from '@app/lib/ui-helpers';
import { visibleAttachmentViews, rewriteCidReferences } from '@app/lib/attachment-view';
import { invitesForAttachments } from '@app/lib/calendar-invite';

export const dynamic = 'force-dynamic';

type Sort = 'newest' | 'oldest';

const FOLDER_ICONS: Record<string, typeof Inbox> = {
  Inbox,
  Starred: Star,
  Snoozed: Clock,
  Sent: Send,
  Drafts: FileText,
  Spam: ShieldAlert,
  Trash: Trash2,
  Archive,
};

function buildHref(
  folder: string,
  params: { q?: string; sort?: Sort; thread?: string; filter?: string },
): string {
  const sp = new URLSearchParams();
  if (params.q) sp.set('q', params.q);
  if (params.sort && params.sort !== 'newest') sp.set('sort', params.sort);
  if (params.filter) sp.set('filter', params.filter);
  if (params.thread) sp.set('thread', params.thread);
  const qs = sp.toString();
  return `/mail/${encodeURIComponent(folder)}${qs ? `?${qs}` : ''}`;
}

export default async function FolderPage({
  params,
  searchParams,
}: {
  params: { folder: string };
  searchParams: { q?: string; thread?: string; sort?: Sort; filter?: string };
}) {
  const folder = decodeURIComponent(params.folder);
  if (!isSystemFolder(folder)) notFound();

  const query = searchParams.q?.trim();
  const sort: Sort = searchParams.sort === 'oldest' ? 'oldest' : 'newest';
  const filter =
    searchParams.filter === 'unread' || searchParams.filter === 'starred'
      ? searchParams.filter
      : '';
  const selectedThreadId = searchParams.thread;

  // Resolve the open conversation first and mark it read, so the list reflects read state (SYS-MBX-004).
  let openThread = null;
  if (selectedThreadId) {
    try {
      const t = await platform.mailbox.getThread(selectedThreadId);
      // ONE write for the whole thread — per-message marking rewrote the mailbox document each time.
      const unread = t.messages.filter((m) => !m.read).map((m) => m.id);
      if (unread.length > 0) await platform.mailbox.markManyRead(unread, true);
      openThread = t;
    } catch {
      openThread = null;
    }
  }

  const now = new Date();
  let summaries: ThreadSummary[];

  if (query) {
    const results = await platform.mailbox.search(query);
    summaries = results.map((m) => ({
      threadId: m.threadId,
      subject: m.subject,
      from: m.from,
      snippet: m.snippet,
      lastActivityAt: m.receivedAt,
      unread: !m.read,
      starred: m.starred,
      count: 1,
      hasAttachment: (m.attachments?.length ?? 0) > 0,
      time: formatListTime(m.receivedAt, now),
      group: dateGroup(m.receivedAt, now),
    }));
  } else {
    const threads = await platform.mailbox.listFolder(folder);
    summaries = threads.map((t) => {
      const last = t.messages[t.messages.length - 1]!;
      return {
        threadId: t.threadId,
        subject: t.subject,
        from: last.from,
        snippet: last.snippet,
        lastActivityAt: t.lastActivityAt,
        unread: t.unread,
        starred: t.messages.some((m) => m.starred),
        count: t.messages.length,
        hasAttachment: t.hasAttachment,
        time: formatListTime(t.lastActivityAt, now),
        group: dateGroup(t.lastActivityAt, now),
      };
    });
  }

  summaries.sort((a, b) => {
    const diff = new Date(a.lastActivityAt).getTime() - new Date(b.lastActivityAt).getTime();
    return sort === 'oldest' ? diff : -diff;
  });

  const visible =
    filter === 'unread'
      ? summaries.filter((s) => s.unread)
      : filter === 'starred'
        ? summaries.filter((s) => s.starred)
        : summaries;

  const heading = query ? `Search: “${query}”` : folder;
  const hasThread = Boolean(openThread);

  // Resolve the open thread's label names + previous/next conversation for in-pane navigation.
  let threadLabels: string[] = [];
  let prevHref: string | undefined;
  let nextHref: string | undefined;
  let signatureHtml = '';
  if (openThread) {
    const settings = await platform.repo.getSettings();
    signatureHtml = resolveSignature(settings, platform.owner)?.html ?? '';
    const allLabels = await platform.repo.labels();
    const nameById = new Map(allLabels.map((l) => [l.id, l.name]));
    const ids = new Set<string>();
    for (const m of openThread.messages) for (const id of m.labelIds ?? []) ids.add(id);
    threadLabels = [...ids].map((id) => nameById.get(id) ?? id);
    const idx = visible.findIndex((s) => s.threadId === selectedThreadId);
    if (idx > 0) {
      prevHref = buildHref(folder, { q: query, sort, filter, thread: visible[idx - 1]!.threadId });
    }
    if (idx >= 0 && idx < visible.length - 1) {
      nextHref = buildHref(folder, { q: query, sort, filter, thread: visible[idx + 1]!.threadId });
    }
  }

  // Build the reading-pane messages (including any calendar-invite cards) once, off the open thread.
  const readingMessages = openThread
    ? await Promise.all(
        openThread.messages.map(async (m) => {
          const invites = await invitesForAttachments(
            platform.blobs,
            m.attachments,
            platform.owner,
            now,
            // Overlay the viewer's stored RSVP so an accepted invite doesn't render "Awaiting" forever.
            (uid) => platform.calendar.findByUid(platform.calendarId, uid),
          );
          const inviteIds = new Set(invites.map((i) => i.attachmentId));
          return {
            id: m.id,
            from: m.from,
            to: m.to,
            receivedAt: m.receivedAt,
            time: formatFullTime(m.receivedAt),
            // Resolve inline cid: images to serving URLs so they render in the body.
            body: rewriteCidReferences(m.body, m.id, m.attachments),
            // Real attachments only — inline images and invite .ics parts are excluded.
            attachments: visibleAttachmentViews(m.id, m.body, m.attachments, inviteIds),
            invites,
          };
        }),
      )
    : [];

  const emptyLabel = query
    ? 'No messages match your search.'
    : filter === 'unread'
      ? 'No unread conversations.'
      : filter === 'starred'
        ? 'No starred conversations.'
        : `${folder} is empty.`;

  const HeadingIcon = query ? SearchIcon : (FOLDER_ICONS[folder] ?? Inbox);

  return (
    <div className="flex h-full min-h-0">
      {/* List pane — full width by default (Notion), narrows when a thread is open */}
      <section
        aria-label="Conversation list"
        className={cn(
          'flex h-full min-h-0 w-full flex-col bg-background',
          hasThread ? 'hidden border-r border-border md:flex md:w-[420px] md:shrink-0' : 'flex-1',
        )}
      >
        {/* Header: view title + actions */}
        <div className="flex h-12 shrink-0 items-center gap-2 px-4">
          <HeadingIcon
            className={cn(
              'size-[18px] shrink-0',
              folder === 'Inbox' ? 'text-destructive' : 'text-muted-foreground',
            )}
            aria-hidden="true"
          />
          <h1 className="truncate font-serif text-xl font-normal tracking-tight">{heading}</h1>
          <span aria-live="polite" className="shrink-0 text-xs text-muted-foreground">
            {visible.length}
          </span>
          <div className="ml-auto flex items-center gap-1">
            {query ? (
              <a
                href="/mail/Inbox"
                className="rounded-md px-2 py-1 text-xs font-medium text-primary transition-colors hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                Reset filters
              </a>
            ) : (
              <ListSort sort={sort} />
            )}
            <ListRefresh />
          </div>
        </div>

        {/* Filter bar */}
        {!query && (
          <div className="flex shrink-0 items-center gap-1 border-b border-border px-3 pb-2">
            <ListFilters current={filter} />
          </div>
        )}

        <div className="min-h-0 flex-1 overflow-auto scrollbar-soft">
          <MessageQueue
            threads={visible}
            emptyLabel={emptyLabel}
            activeId={selectedThreadId}
            {...(query ? { highlight: query } : {})}
            linkMode={{
              basePath: `/mail/${encodeURIComponent(folder)}`,
              baseParams: {
                ...(query ? { q: query } : {}),
                ...(sort === 'oldest' ? { sort } : {}),
                ...(filter ? { filter } : {}),
              },
            }}
          />
        </div>
      </section>

      {/* Reading pane — only when a conversation is open */}
      {openThread && (
        <section aria-label="Reading pane" className="h-full min-h-0 flex-1">
          <ThreadView
            signatureHtml={signatureHtml}
            thread={{
              threadId: openThread.threadId,
              subject: openThread.subject,
              messages: readingMessages,
            }}
            labels={threadLabels}
            backHref={buildHref(folder, { q: query, sort, filter })}
            prevHref={prevHref}
            nextHref={nextHref}
          />
        </section>
      )}
    </div>
  );
}
