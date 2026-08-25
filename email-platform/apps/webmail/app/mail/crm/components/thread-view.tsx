'use client';

import { useEffect, useRef, useTransition } from 'react';
import {
  Badge,
  Button,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
  cn,
} from '@email-platform/ui';
import { MoreVertical, UserCheck } from 'lucide-react';
import {
  formatRelative,
  statusLabel,
  type ConversationStatus,
  type ConversationVM,
  type MessageVM,
} from '../crm-lib';
import {
  assignConversationAction,
  markConversationReadAction,
  setConversationStatusAction,
} from '../actions';
import { Composer } from './composer';

const STATUSES: ConversationStatus[] = ['open', 'pending', 'closed'];

/** One WhatsApp thread: header actions, the message log, and the reply composer. */
export function ThreadView({
  conversation,
  messages,
  agentId,
  whatsappConnected,
}: {
  conversation: ConversationVM | null;
  messages: MessageVM[];
  agentId: string;
  whatsappConnected: boolean;
}) {
  const [, startTransition] = useTransition();
  const bottom = useRef<HTMLDivElement>(null);
  const conversationId = conversation?.id;
  const unreadCount = conversation?.unreadCount ?? 0;

  // Opening a thread is what marks it read — the effect keys off the id so switching threads runs
  // it again, and off the count so it does not re-fire on every re-render of an already-read one.
  useEffect(() => {
    if (!conversationId || unreadCount === 0) return;
    void markConversationReadAction(conversationId);
  }, [conversationId, unreadCount]);

  useEffect(() => {
    bottom.current?.scrollIntoView({ block: 'end' });
  }, [conversationId, messages.length]);

  if (!conversation) {
    return (
      <section className="flex min-w-0 flex-1 items-center justify-center p-8 text-center">
        <p className="max-w-sm text-sm text-muted-foreground">
          Select a conversation, or wait for someone to message your WhatsApp number — new threads
          appear here automatically.
        </p>
      </section>
    );
  }

  const setStatus = (status: ConversationStatus) =>
    startTransition(async () => {
      await setConversationStatusAction(conversation.id, status);
    });

  const toggleAssignment = () =>
    startTransition(async () => {
      await assignConversationAction(
        conversation.id,
        conversation.assignedAgentId === agentId ? null : agentId,
      );
    });

  return (
    <section className="flex min-w-0 flex-1 flex-col">
      <header className="flex items-center gap-3 border-b border-border px-4 py-2.5">
        <div className="min-w-0 flex-1">
          <h2 className="truncate text-sm font-medium">{conversation.contact.name}</h2>
          <p className="truncate text-xs text-muted-foreground">
            {conversation.contact.phone}
            {conversation.contact.company ? ` · ${conversation.contact.company}` : ''}
          </p>
        </div>
        <Badge variant="secondary" className="capitalize">
          {conversation.status}
        </Badge>
        <Button
          type="button"
          size="sm"
          variant={conversation.assignedAgentId === agentId ? 'secondary' : 'ghost'}
          onClick={toggleAssignment}
        >
          <UserCheck className="mr-1.5 size-4" aria-hidden="true" />
          {conversation.assignedAgentId
            ? conversation.assignedAgentId === agentId
              ? 'Assigned to me'
              : conversation.assignedAgentId
            : 'Assign to me'}
        </Button>
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button type="button" size="icon" variant="ghost" aria-label="Conversation actions">
              <MoreVertical className="size-4" aria-hidden="true" />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end">
            {STATUSES.filter((status) => status !== conversation.status).map((status) => (
              <DropdownMenuItem
                key={status}
                onSelect={() => setStatus(status)}
                className="capitalize"
              >
                Mark {status}
              </DropdownMenuItem>
            ))}
          </DropdownMenuContent>
        </DropdownMenu>
      </header>

      <div className="min-h-0 flex-1 space-y-2 overflow-y-auto scrollbar-soft bg-muted/30 px-4 py-4">
        {messages.length === 0 && (
          <p className="py-8 text-center text-sm text-muted-foreground">No messages yet.</p>
        )}
        {messages.map((message) => (
          <MessageBubble key={message.id} message={message} />
        ))}
        <div ref={bottom} />
      </div>

      <Composer
        conversationId={conversation.id}
        disabled={!whatsappConnected || !conversation.withinServiceWindow}
        notice={
          !whatsappConnected
            ? 'WhatsApp is not connected — add your Meta credentials in CRM settings to reply.'
            : !conversation.withinServiceWindow
              ? 'The 24-hour reply window has closed. Only an approved template can reopen this conversation.'
              : conversation.serviceWindowHoursLeft <= 2
                ? `The reply window closes in under ${conversation.serviceWindowHoursLeft + 1} h.`
                : null
        }
      />
    </section>
  );
}

/** One bubble — inbound on the left, ours on the right, with media and delivery state. */
function MessageBubble({ message }: { message: MessageVM }) {
  const mine = message.senderType !== 'customer';
  return (
    <div className={cn('flex', mine ? 'justify-end' : 'justify-start')}>
      <div
        className={cn(
          'max-w-[75%] rounded-2xl px-3 py-2 text-sm shadow-sm',
          mine ? 'bg-primary text-primary-foreground' : 'bg-background',
          message.status === 'failed' && 'ring-1 ring-destructive',
        )}
      >
        {message.mediaUrl && message.mediaType?.startsWith('image/') && (
          // Proxied WhatsApp media, streamed by /api/crm/media — not a local asset next/image can optimise.
          <img
            src={message.mediaUrl}
            alt={message.mediaFilename ?? 'Photo'}
            className="mb-1.5 max-h-64 rounded-lg"
          />
        )}
        {message.mediaUrl && !message.mediaType?.startsWith('image/') && (
          <a
            href={message.mediaUrl}
            target="_blank"
            rel="noreferrer"
            className="mb-1.5 block underline underline-offset-2"
          >
            {message.mediaFilename ?? 'Attachment'}
          </a>
        )}
        {message.contentText && (
          <p className="whitespace-pre-wrap break-words">{message.contentText}</p>
        )}
        <p
          className={cn(
            'mt-1 flex items-center gap-1.5 text-[10px]',
            mine ? 'text-primary-foreground/70' : 'text-muted-foreground',
          )}
        >
          <span>{formatRelative(message.createdAt)}</span>
          {mine && <span>· {statusLabel(message.status)}</span>}
        </p>
        {message.errorMessage && (
          <p className="mt-1 text-[10px] text-destructive">{message.errorMessage}</p>
        )}
      </div>
    </div>
  );
}
