'use client';

import { Fragment, useState } from 'react';
import {
  Avatar,
  AvatarFallback,
  Button,
  Textarea,
  cn,
  sanitizeEmailHtml,
  chatHtmlToMarkdown,
} from '@email-platform/ui';
import { MessageSquare, Pin, Forward } from 'lucide-react';
import { avatarClass, formatListTime } from '@app/lib/ui-helpers';
import { EventInviteCard } from '@app/components/event-invite-card';
import { PresenceDot } from '../presence-dot';
import { MessageActions } from './message-actions';
import { ReactionChips } from './reaction-chips';
import { AttachmentList } from './attachment-list';
import { respondToChatInvite } from '../actions';
import type { MessageVM, ComposerFormat } from './types';

export interface MessageRowProps {
  message: MessageVM;
  /** When false, the sender avatar/name/time header is hidden (grouped under the message above). */
  showHeader: boolean;
  /** Sender online state (§3.3): true/false overlays a presence dot on the avatar; undefined = none. */
  senderOnline?: boolean;
  onReact: (emoji: string) => void;
  /** `opts.format` carries the row's format up so a formatted edit re-transforms instead of leaking. */
  onEdit: (body: string, opts?: { format?: ComposerFormat }) => void;
  onDelete: () => void;
  onOpenThread: () => void;
  /** Pin/unpin this message to its conversation (§4.1); the action bar toggles on `message.pinned`. */
  onPin?: () => void;
  onUnpin?: () => void;
  /** Open the forward dialog for this message (§4.2). */
  onForward?: () => void;
}

/** 1–2 letter initials for an avatar fallback from a name or email. */
function initialsOf(seed: string): string {
  const parts = seed.split(/\s+/).filter(Boolean);
  const letters = parts.length > 1 ? parts[0]![0]! + parts[1]![0]! : seed.slice(0, 2);
  return letters.toUpperCase();
}

const URL_OR_MENTION = /(https?:\/\/[^\s]+)|(@[\w.+-]+@[\w.-]+\.[\w-]+|@[\w][\w.-]*)/g;

/**
 * Render a message body "soft": plain text with URLs linkified and @mentions emphasised. We never
 * inject raw HTML — every token is a React node, so this is XSS-safe by construction. Mentions in the
 * message's `mentions` list (and any `@handle`) get a subtle pill; links open in a new tab.
 */
function renderBody(body: string): React.ReactNode {
  const nodes: React.ReactNode[] = [];
  let last = 0;
  let key = 0;
  for (const match of body.matchAll(URL_OR_MENTION)) {
    const index = match.index ?? 0;
    if (index > last) nodes.push(<Fragment key={key++}>{body.slice(last, index)}</Fragment>);
    const [token, url, mention] = match;
    if (url) {
      nodes.push(
        <a
          key={key++}
          href={url}
          target="_blank"
          rel="noopener noreferrer"
          className="text-primary underline underline-offset-2 hover:no-underline"
        >
          {url}
        </a>,
      );
    } else if (mention) {
      nodes.push(
        <span key={key++} className="rounded bg-primary/10 px-1 font-medium text-primary">
          {mention}
        </span>,
      );
    }
    last = index + token.length;
  }
  if (last < body.length) nodes.push(<Fragment key={key++}>{body.slice(last)}</Fragment>);
  return nodes;
}

/**
 * Render a formatted (`format === 'html'`) body. The body was already sanitized at the server-action
 * boundary; we re-sanitize on render as defence-in-depth (same deterministic `sanitizeEmailHtml`,
 * cheap to run twice) so a body that somehow reached the client unsanitized still cannot execute. The
 * output is a fixed, closed set of tags (strong/em/s/code/a) — never arbitrary user HTML.
 */
function renderHtmlBody(body: string): React.ReactNode {
  return (
    <span
      className="tm-rich [&_a]:text-primary [&_a]:underline [&_a]:underline-offset-2 [&_code]:rounded [&_code]:bg-accent [&_code]:px-1 [&_code]:py-0.5 [&_code]:font-mono [&_code]:text-[0.85em]"
      // Re-sanitized here (D2 defence-in-depth); the input is a fixed, closed tag set — never raw user HTML.
      dangerouslySetInnerHTML={{ __html: sanitizeEmailHtml(body) }}
    />
  );
}

/**
 * A single message line: avatar-initial + sender + time header (when starting a group), the body
 * (soft-rendered, tombstoned when deleted, "(edited)" when edited), an inline-edit affordance for the
 * author, a hover action bar top-right, and the reaction chips row below.
 */
export function MessageRow({
  message,
  showHeader,
  senderOnline,
  onReact,
  onEdit,
  onDelete,
  onOpenThread,
  onPin,
  onUnpin,
  onForward,
}: MessageRowProps) {
  // The inline-edit textarea works in the composer's MARKDOWN, so a formatted (html) message seeds its
  // draft from the reverse-converted source — editing then round-trips back through the send transform
  // instead of exposing raw tags. A plain message seeds from its body unchanged.
  const editSeed = message.format === 'html' ? chatHtmlToMarkdown(message.body) : message.body;
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(editSeed);
  const deleted = Boolean(message.deletedAt);
  const senderLabel = message.senderName || message.senderEmail;
  const replyCount = message.replyCount ?? 0;

  // Event attachments that parsed to an invitation render as the rich EventInviteCard; everything else
  // (files, images, audio, and any event whose .ics failed to parse) stays on the download-card path.
  const attachments = message.attachments ?? [];
  const eventInvites = attachments.filter((a) => a.kind === 'event' && a.calendarInvite);
  const otherAttachments = attachments.filter((a) => !(a.kind === 'event' && a.calendarInvite));

  const saveEdit = () => {
    const trimmed = draft.trim();
    setEditing(false);
    // Compare against the markdown seed so an unchanged formatted message is not needlessly re-saved.
    // A formatted message's draft is markdown, so tell the edit path to re-transform it (not store raw).
    if (trimmed && trimmed !== editSeed) {
      onEdit(trimmed, message.format === 'html' ? { format: 'markdown' } : undefined);
    }
  };

  return (
    <div
      id={`msg-${message.id}`}
      className="group relative flex items-start gap-3 rounded-md px-2 py-1 hover:bg-sidebar-accent/40"
    >
      <div className="w-8 shrink-0">
        {showHeader ? (
          <span className="relative inline-block">
            <Avatar className="size-8">
              <AvatarFallback
                className={cn('text-[11px] font-semibold', avatarClass(message.senderEmail))}
              >
                {initialsOf(senderLabel)}
              </AvatarFallback>
            </Avatar>
            {senderOnline !== undefined && (
              <PresenceDot
                online={senderOnline}
                label={senderLabel}
                className="absolute -bottom-0.5 -right-0.5"
              />
            )}
          </span>
        ) : (
          <span
            aria-hidden="true"
            className="hidden justify-center pt-0.5 text-[10px] text-muted-foreground group-hover:flex"
          >
            {formatListTime(message.createdAt)}
          </span>
        )}
      </div>

      <div className="min-w-0 flex-1">
        {/* Pinned label above the header (§4.1): renders for everyone once the message is pinned. */}
        {message.pinned && !deleted && (
          <p className="mb-0.5 flex items-center gap-1 text-[11px] font-medium text-muted-foreground">
            <Pin className="size-3" aria-hidden="true" />
            Pinned to this conversation
          </p>
        )}

        {showHeader && (
          <p className="flex items-baseline gap-2">
            <span className="text-sm font-semibold">{senderLabel}</span>
            <span className="text-xs text-muted-foreground">
              {formatListTime(message.createdAt)}
            </span>
          </p>
        )}

        {/* Forwarded-from attribution (§4.2): a quote card rendered from the snapshot, above the note. */}
        {message.forwardedFrom && !deleted && (
          <p className="mt-0.5 flex items-center gap-1 text-xs text-muted-foreground">
            <Forward className="size-3" aria-hidden="true" />
            Forwarded from{' '}
            <span className="font-medium text-foreground">
              {message.forwardedFrom.senderName || message.forwardedFrom.senderEmail}
            </span>
          </p>
        )}

        {deleted ? (
          <p className="mt-0.5 text-sm italic text-muted-foreground">This message was deleted</p>
        ) : editing ? (
          <div className="mt-1 space-y-2">
            <label htmlFor={`edit-${message.id}`} className="sr-only">
              Edit message
            </label>
            <Textarea
              id={`edit-${message.id}`}
              autoFocus
              value={draft}
              rows={2}
              className="text-sm"
              onChange={(e) => setDraft(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !e.shiftKey) {
                  e.preventDefault();
                  saveEdit();
                } else if (e.key === 'Escape') {
                  setDraft(editSeed);
                  setEditing(false);
                }
              }}
            />
            <div className="flex gap-2">
              <Button type="button" size="sm" onClick={saveEdit}>
                Save
              </Button>
              <Button
                type="button"
                size="sm"
                variant="ghost"
                onClick={() => {
                  setDraft(editSeed);
                  setEditing(false);
                }}
              >
                Cancel
              </Button>
            </div>
          </div>
        ) : (
          <p className="mt-0.5 whitespace-pre-wrap break-words text-sm text-foreground">
            {message.format === 'html' ? renderHtmlBody(message.body) : renderBody(message.body)}
            {message.editedAt && (
              <span className="ml-1 text-xs text-muted-foreground">(edited)</span>
            )}
          </p>
        )}

        {!deleted && !editing && otherAttachments.length > 0 && (
          <AttachmentList attachments={otherAttachments} />
        )}

        {!deleted &&
          !editing &&
          eventInvites.map((a) => (
            <EventInviteCard
              key={a.id}
              messageId={message.id}
              invite={a.calendarInvite!}
              onRespond={(value) => respondToChatInvite(message.id, a.id, value)}
            />
          ))}

        {!deleted && !editing && replyCount > 0 && (
          <button
            type="button"
            onClick={onOpenThread}
            className="mt-1 flex items-center gap-1.5 rounded px-1 text-xs font-medium text-primary hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <MessageSquare className="size-3.5" aria-hidden="true" />
            <span>
              {replyCount} {replyCount === 1 ? 'reply' : 'replies'}
            </span>
            {message.lastReplyAt && (
              <span className="font-normal text-muted-foreground">
                Last reply {formatListTime(message.lastReplyAt)}
              </span>
            )}
          </button>
        )}

        {!deleted && !editing && message.reactions.length > 0 && (
          <ReactionChips reactions={message.reactions} onReact={onReact} />
        )}
      </div>

      {!deleted && !editing && (
        <div className="absolute right-2 top-0 -translate-y-1/2 opacity-0 transition-opacity focus-within:opacity-100 group-hover:opacity-100">
          <MessageActions
            mine={message.mine}
            pinned={Boolean(message.pinned)}
            onReact={onReact}
            onReply={onOpenThread}
            onEdit={() => {
              setDraft(editSeed);
              setEditing(true);
            }}
            onDelete={onDelete}
            onPin={() => onPin?.()}
            onUnpin={() => onUnpin?.()}
            onForward={() => onForward?.()}
          />
        </div>
      )}
    </div>
  );
}
