'use client';

import { useEffect, useRef, useState, useTransition, type ReactNode } from 'react';
import Link from 'next/link';
import { useRouter, usePathname, useSearchParams } from 'next/navigation';
import { Avatar, AvatarFallback, Switch, cn } from '@email-platform/ui';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@email-platform/ui/dropdown-menu';
import {
  ArrowLeft,
  ChevronUp,
  ChevronDown,
  Clock,
  MailOpen,
  Archive,
  Trash2,
  Printer,
  MoreHorizontal,
  Star,
  Reply,
  Forward,
  X,
} from 'lucide-react';
import {
  snoozeThread,
  archiveThread,
  trashThread,
  markThreadReadByThread,
  starThread,
} from '@app/lib/mail-actions';
import { MessageBody } from '@app/components/message-body';
import { ThreadLabelBar } from '@app/components/thread-label-bar';
import { useCollapseQuotes } from '@app/lib/use-collapse-quotes';
import { InlineReply } from '@app/components/inline-reply';
import { ThreadAttachmentBar } from '@app/components/thread-attachment-bar';
import { EventInviteCard } from '@app/components/event-invite-card';
import type { CalendarInviteVM } from '@app/lib/calendar-invite';
import type { MessageAttachmentView } from '@app/lib/attachment-view';
import { displayName, initials, avatarClass, stripHtml, TIME_LOCALE } from '@app/lib/ui-helpers';

type ReplyState = { mode: 'reply' | 'forward'; message: ThreadViewMessage };

const PROSE =
  'text-sm leading-relaxed text-foreground/90 [&_a]:underline [&_a]:text-primary [&_blockquote]:border-l-2 [&_blockquote]:border-border [&_blockquote]:pl-3 [&_blockquote]:text-muted-foreground [&_h1]:text-xl [&_h1]:font-bold [&_h2]:text-lg [&_h2]:font-bold [&_h3]:text-base [&_h3]:font-semibold [&_ol]:list-decimal [&_ol]:pl-5 [&_ul]:list-disc [&_ul]:pl-5 [&_pre]:rounded-lg [&_pre]:bg-secondary [&_pre]:p-2 [&_pre]:font-mono [&_pre]:text-[13px] [&_p]:my-2';

const isHtml = (s: string) => /<\/?[a-z][\s\S]*>/i.test(s);

export interface ThreadViewMessage {
  id: string;
  from: string;
  to: string[];
  receivedAt: string;
  /** Server-formatted timestamp; avoids client/server locale hydration mismatch. */
  time: string;
  body: string;
  attachments?: MessageAttachmentView[];
  /** Calendar invitations parsed from this message's `.ics` attachments (server-built). */
  invites?: CalendarInviteVM[];
}

export interface ThreadViewData {
  threadId: string;
  subject: string;
  messages: ThreadViewMessage[];
}

function iconBtn(active?: boolean) {
  return cn(
    'flex size-8 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-accent hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
    active && 'text-warning hover:text-warning',
  );
}

function snoozeOptions(): { label: string; at: Date }[] {
  const base = new Date();
  const at = (days: number, hour: number) => {
    const d = new Date(base);
    d.setDate(d.getDate() + days);
    d.setHours(hour, 0, 0, 0);
    return d;
  };
  const laterToday = new Date(base);
  laterToday.setHours(base.getHours() + 3, 0, 0, 0);
  return [
    { label: 'Later today', at: laterToday },
    { label: 'Tomorrow', at: at(1, 8) },
    { label: 'This weekend', at: at((6 - base.getDay() + 7) % 7 || 6, 8) },
    { label: 'Next week', at: at((8 - base.getDay()) % 7 || 7, 8) },
  ];
}

/**
 * Reading/detail pane (Doc-2 UI-THREAD): nav + action cluster, title + label bar, and message cards
 * with reply/forward that open the docked composer prefilled. Rendered HTML bodies are sanitised.
 */
export function ThreadView({
  thread,
  labels = [],
  backHref,
  prevHref,
  nextHref,
  signatureHtml = '',
}: {
  thread: ThreadViewData;
  labels?: string[];
  backHref?: string;
  prevHref?: string;
  nextHref?: string;
  /** Resolved signature HTML appended after the quoted block in a reply/forward (SYS-MBX-007). */
  signatureHtml?: string;
}) {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const [pending, start] = useTransition();
  const [reply, setReply] = useState<ReplyState | null>(null);
  const [collapseQuotes, setCollapseQuotes] = useCollapseQuotes();
  const composerRef = useRef<HTMLDivElement>(null);
  const rootRef = useRef<HTMLElement>(null);

  const subject = thread.subject || '(no subject)';

  // "Close" drops the `thread` param, keeping any other params, so the folder page renders list-only.
  const close = useRef(() => {});
  close.current = () => {
    const sp = new URLSearchParams(searchParams?.toString() ?? '');
    sp.delete('thread');
    const qs = sp.toString();
    router.push(qs ? `${pathname}?${qs}` : pathname);
  };

  // Escape closes the reading pane, unless the focus is inside an input/textarea/contenteditable or
  // an open dialog/menu (child inputs manage their own Escape and stopPropagation).
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      const target = e.target instanceof Element ? e.target : null;
      if (
        target?.closest('input, textarea, [contenteditable="true"], [role="dialog"], [role="menu"]')
      )
        return;
      close.current();
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, []);

  // Click-outside closes the pane. Clicks on a thread list link (href contains `thread=`) still
  // navigate normally, and clicks inside a dialog/menu are ignored.
  useEffect(() => {
    const onMouseDown = (e: MouseEvent) => {
      const target = e.target instanceof Element ? e.target : null;
      if (!target) return;
      if (rootRef.current?.contains(target)) return;
      if (target.closest('a[href*="thread="]')) return;
      if (target.closest('[role="dialog"], [role="menu"]')) return;
      close.current();
    };
    document.addEventListener('mousedown', onMouseDown);
    return () => document.removeEventListener('mousedown', onMouseDown);
  }, []);
  const run = (fn: () => Promise<void>) =>
    start(async () => {
      await fn();
      router.refresh();
    });

  const lastMessage = thread.messages[thread.messages.length - 1];

  // Real attachments across the whole conversation, docked in one tray at the bottom of the pane.
  // Inline/signature images are already filtered out server-side (they render in the body).
  const threadAttachments = thread.messages.flatMap((m) => m.attachments ?? []);

  const replySubject = (mode: 'reply' | 'forward') =>
    mode === 'reply'
      ? subject.toLowerCase().startsWith('re:')
        ? subject
        : `Re: ${subject}`
      : subject.toLowerCase().startsWith('fwd:')
        ? subject
        : `Fwd: ${subject}`;

  const forwardBody = (m: ThreadViewMessage) => {
    const bodyHtml = isHtml(m.body) ? m.body : `<p>${stripHtml(m.body)}</p>`;
    return `<p><br></p><p>---------- Forwarded message ----------</p><p>From: ${m.from}</p><p>To: ${m.to.join(', ')}</p><p>Subject: ${subject}</p><p><br></p>${bodyHtml}`;
  };

  // The signature is appended AFTER the quoted block (reply) or forwarded body (forward), so the
  // caret lands above it. It is already sanitized on save; sanitize-on-send is the canonical guard.
  const signatureBlock = signatureHtml ? `<p><br></p>${signatureHtml}` : '';

  const initialBodyFor = (mode: 'reply' | 'forward', m: ThreadViewMessage): string =>
    mode === 'forward' ? `${forwardBody(m)}${signatureBlock}` : `<p><br></p>${signatureBlock}`;

  // Bring the composer into view when it opens.
  useEffect(() => {
    if (reply) composerRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
  }, [reply]);

  const NavLink = ({
    href,
    label,
    icon: Icon,
  }: {
    href?: string;
    label: string;
    icon: typeof ChevronUp;
  }) =>
    href ? (
      <Link href={href} aria-label={label} className={iconBtn()}>
        <Icon className="size-4" aria-hidden="true" />
      </Link>
    ) : (
      <span aria-hidden="true" className={cn(iconBtn(), 'pointer-events-none opacity-30')}>
        <Icon className="size-4" />
      </span>
    );

  const HeaderBtn = ({
    label,
    onClick,
    children,
  }: {
    label: string;
    onClick: () => void;
    children: ReactNode;
  }) => (
    <button type="button" aria-label={label} title={label} onClick={onClick} className={iconBtn()}>
      {children}
    </button>
  );

  return (
    <article
      ref={rootRef}
      className="flex h-full min-h-0 flex-col bg-background"
      aria-busy={pending}
    >
      {/* Top action bar */}
      <div className="flex h-11 shrink-0 items-center gap-0.5 border-b border-border px-2">
        <button
          type="button"
          aria-label="Close conversation"
          title="Close conversation"
          onClick={() => close.current()}
          className={iconBtn()}
        >
          <X className="size-4" aria-hidden="true" />
        </button>
        {backHref && (
          <Link
            href={backHref}
            aria-label="Back to conversations"
            className={cn(iconBtn(), 'md:hidden')}
          >
            <ArrowLeft className="size-4" aria-hidden="true" />
          </Link>
        )}
        <NavLink href={prevHref} label="Previous conversation" icon={ChevronUp} />
        <NavLink href={nextHref} label="Next conversation" icon={ChevronDown} />

        <div className="ml-auto flex items-center gap-0.5">
          <label className="mr-1 hidden items-center gap-1.5 text-xs text-muted-foreground sm:flex">
            <span>Collapse quoted text</span>
            <Switch
              checked={collapseQuotes}
              onCheckedChange={setCollapseQuotes}
              aria-label="Collapse quoted text"
              className="scale-90"
            />
          </label>
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <button type="button" aria-label="Snooze" title="Snooze" className={iconBtn()}>
                <Clock className="size-4" aria-hidden="true" />
              </button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-48">
              {snoozeOptions().map((o) => (
                <DropdownMenuItem
                  key={o.label}
                  onSelect={() => run(() => snoozeThread(thread.threadId, o.at.toISOString()))}
                  className="justify-between gap-4"
                >
                  <span>{o.label}</span>
                  <span className="text-xs text-muted-foreground">
                    {o.at.toLocaleDateString(TIME_LOCALE, { weekday: 'short' })}{' '}
                    {o.at.toLocaleTimeString(TIME_LOCALE, { hour: 'numeric', hour12: true })}
                  </span>
                </DropdownMenuItem>
              ))}
            </DropdownMenuContent>
          </DropdownMenu>

          <HeaderBtn
            label="Mark unread"
            onClick={() => run(() => markThreadReadByThread(thread.threadId, false))}
          >
            <MailOpen className="size-4" aria-hidden="true" />
          </HeaderBtn>
          <HeaderBtn label="Archive" onClick={() => run(() => archiveThread(thread.threadId))}>
            <Archive className="size-4" aria-hidden="true" />
          </HeaderBtn>
          <HeaderBtn label="Delete" onClick={() => run(() => trashThread(thread.threadId))}>
            <Trash2 className="size-4" aria-hidden="true" />
          </HeaderBtn>
          <HeaderBtn label="Print" onClick={() => window.print()}>
            <Printer className="size-4" aria-hidden="true" />
          </HeaderBtn>

          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <button type="button" aria-label="More actions" className={iconBtn()}>
                <MoreHorizontal className="size-4" aria-hidden="true" />
              </button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-44">
              <DropdownMenuItem
                onSelect={() => run(() => starThread(thread.threadId, true))}
                className="gap-2"
              >
                <Star className="size-4" aria-hidden="true" />
                Star
              </DropdownMenuItem>
              <DropdownMenuSeparator />
              <DropdownMenuItem
                onSelect={() => run(() => markThreadReadByThread(thread.threadId, true))}
                className="gap-2"
              >
                <MailOpen className="size-4" aria-hidden="true" />
                Mark read
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      </div>

      {/* Scrollable content */}
      <div className="min-h-0 flex-1 overflow-auto scrollbar-soft">
        <div className="mx-auto max-w-3xl px-4 py-6 md:px-8">
          <h1 className="font-serif text-[1.9rem] font-normal leading-tight tracking-tight text-foreground">
            {subject}
          </h1>
          <div className="mt-2">
            <ThreadLabelBar threadId={thread.threadId} labels={labels} />
          </div>

          <div className="mt-6 space-y-6">
            {thread.messages.map((m) => (
              <section
                key={m.id}
                aria-label={`Message from ${displayName(m.from)}`}
                className="animate-pane-in"
              >
                <header className="flex items-start gap-3 border-b border-border pb-3">
                  <Avatar className="size-9 shrink-0">
                    <AvatarFallback className={cn('text-xs font-semibold', avatarClass(m.from))}>
                      {initials(m.from)}
                    </AvatarFallback>
                  </Avatar>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-baseline justify-between gap-2">
                      <p className="truncate text-sm">
                        <span className="font-semibold text-foreground">{displayName(m.from)}</span>{' '}
                        <span className="text-muted-foreground">&lt;{m.from}&gt;</span>
                      </p>
                      <div className="flex shrink-0 items-center gap-0.5">
                        <button
                          type="button"
                          aria-label="Reply"
                          title="Reply"
                          onClick={() => setReply({ mode: 'reply', message: m })}
                          className={iconBtn()}
                        >
                          <Reply className="size-3.5" aria-hidden="true" />
                        </button>
                        <button
                          type="button"
                          aria-label="Forward"
                          title="Forward"
                          onClick={() => setReply({ mode: 'forward', message: m })}
                          className={iconBtn()}
                        >
                          <Forward className="size-3.5" aria-hidden="true" />
                        </button>
                        <time
                          className="ml-1 shrink-0 text-xs text-muted-foreground"
                          dateTime={m.receivedAt}
                        >
                          {m.time}
                        </time>
                      </div>
                    </div>
                    <p className="truncate text-xs text-muted-foreground">To {m.to.join(', ')}</p>
                  </div>
                </header>

                {/* Calendar invites render ABOVE the body so the event summary (when/where/RSVP) is
                    visible the moment the mail opens, instead of buried under the invitation's long
                    HTML body. */}
                {m.invites?.map((invite) => (
                  <EventInviteCard key={invite.attachmentId} messageId={m.id} invite={invite} />
                ))}

                {isHtml(m.body) ? (
                  <MessageBody
                    html={m.body}
                    className={cn('pt-4', PROSE)}
                    collapseQuotes={collapseQuotes}
                  />
                ) : (
                  <div className={cn('whitespace-pre-wrap pt-4', PROSE)}>{m.body}</div>
                )}
              </section>
            ))}
          </div>

          {/* Reply / forward affordance (Notion inline composer) */}
          <div ref={composerRef} className="mt-6">
            {reply ? (
              <InlineReply
                messageId={reply.message.id}
                mode={reply.mode}
                subject={replySubject(reply.mode)}
                defaultTo={reply.mode === 'reply' ? reply.message.from : ''}
                {...(reply.mode === 'forward' || signatureBlock
                  ? { initialBody: initialBodyFor(reply.mode, reply.message) }
                  : {})}
                onClose={() => setReply(null)}
              />
            ) : (
              lastMessage && (
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() => setReply({ mode: 'reply', message: lastMessage })}
                    className="inline-flex items-center gap-2 rounded-lg border border-border px-4 py-2 text-sm font-medium text-foreground transition-colors hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  >
                    <Reply className="size-4" aria-hidden="true" />
                    Reply
                  </button>
                  <button
                    type="button"
                    onClick={() => setReply({ mode: 'forward', message: lastMessage })}
                    className="inline-flex items-center gap-2 rounded-lg border border-border px-4 py-2 text-sm font-medium text-foreground transition-colors hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  >
                    <Forward className="size-4" aria-hidden="true" />
                    Forward
                  </button>
                </div>
              )
            )}
          </div>
        </div>
      </div>

      {/* Attachment tray docked at the bottom of the pane (always reachable, not scrolled away). */}
      <ThreadAttachmentBar items={threadAttachments} />
    </article>
  );
}
