'use client';

import { useEffect, useRef } from 'react';
import { MessageRow } from './message-row';
import type { MessageListProps, MessageVM } from './types';

/** Whether `curr` continues a visual group started by `prev` (same sender, no header repeat). */
function continuesGroup(prev: MessageVM | undefined, curr: MessageVM): boolean {
  if (!prev) return false;
  if (prev.senderEmail.toLowerCase() !== curr.senderEmail.toLowerCase()) return false;
  // Break the group when a deleted tombstone sits between two live lines so the header re-appears.
  if (Boolean(prev.deletedAt) !== Boolean(curr.deletedAt)) return false;
  return true;
}

/**
 * The scrollable thread: a `<ul>` of message rows, grouping consecutive messages from the same
 * sender (only the first row in a run shows the avatar/name/time header). Auto-scrolls to the bottom
 * whenever the message count changes (new inbound / optimistic send). Shows an empty state when the
 * conversation has no messages yet.
 */
export function MessageList({
  messages,
  me,
  isOnline,
  onReact,
  onEdit,
  onDelete,
  onOpenThread,
  onPin,
  onUnpin,
  onForward,
}: MessageListProps) {
  const endRef = useRef<HTMLDivElement | null>(null);
  useEffect(() => {
    endRef.current?.scrollIntoView({ block: 'end' });
  }, [messages.length]);

  if (messages.length === 0) {
    return (
      <div className="min-h-0 flex-1 overflow-auto px-4 py-5 scrollbar-soft md:px-6">
        <p className="mt-8 text-center text-sm text-muted-foreground">No messages yet — say hi.</p>
      </div>
    );
  }

  return (
    <div className="min-h-0 flex-1 overflow-auto px-4 py-4 scrollbar-soft md:px-6">
      <ul aria-label="Messages" className="space-y-0.5">
        {messages.map((message, i) => {
          // Presence dot only for OTHER users (never render my own online state on my messages) and
          // only when the shell provides an `isOnline` resolver.
          const isMine = message.senderEmail.toLowerCase() === me.email.toLowerCase();
          const senderOnline = isOnline && !isMine ? isOnline(message.senderEmail) : undefined;
          return (
            <li key={message.id}>
              <MessageRow
                message={message}
                showHeader={!continuesGroup(messages[i - 1], message)}
                senderOnline={senderOnline}
                onReact={(emoji) => onReact(message.id, emoji)}
                onEdit={(body, opts) => onEdit(message.id, body, opts)}
                onDelete={() => onDelete(message.id)}
                onOpenThread={() => onOpenThread(message.id)}
                onPin={() => onPin?.(message.id)}
                onUnpin={() => onUnpin?.(message.id)}
                onForward={() => onForward?.(message)}
              />
            </li>
          );
        })}
      </ul>
      <div ref={endRef} aria-hidden="true" />
    </div>
  );
}
