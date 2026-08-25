'use client';

import { useMemo, useState } from 'react';
import Link from 'next/link';
import { Badge, Input, cn } from '@email-platform/ui';
import { Search } from 'lucide-react';
import { formatRelative, type ConversationStatus, type ConversationVM } from '../crm-lib';

const FILTERS: { key: ConversationStatus | 'all'; label: string }[] = [
  { key: 'open', label: 'Open' },
  { key: 'pending', label: 'Pending' },
  { key: 'closed', label: 'Closed' },
  { key: 'all', label: 'All' },
];

/** The inbox queue: status filter, search, and one row per thread. */
export function ConversationList({
  conversations,
  selectedId,
}: {
  conversations: ConversationVM[];
  selectedId: string | null;
}) {
  const [filter, setFilter] = useState<ConversationStatus | 'all'>('open');
  const [query, setQuery] = useState('');

  const visible = useMemo(() => {
    const needle = query.trim().toLowerCase();
    return conversations.filter((conversation) => {
      if (filter !== 'all' && conversation.status !== filter) return false;
      if (!needle) return true;
      return (
        conversation.contact.name.toLowerCase().includes(needle) ||
        conversation.contact.phone.includes(needle) ||
        (conversation.lastMessageText ?? '').toLowerCase().includes(needle)
      );
    });
  }, [conversations, filter, query]);

  return (
    <aside className="flex w-full max-w-xs shrink-0 flex-col border-r border-border md:w-80">
      <div className="space-y-2 border-b border-border p-3">
        <div className="relative">
          <Search
            className="pointer-events-none absolute left-2.5 top-1/2 size-4 -translate-y-1/2 text-muted-foreground"
            aria-hidden="true"
          />
          <Input
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Search conversations"
            aria-label="Search conversations"
            className="pl-8"
          />
        </div>
        <div className="flex gap-1" role="tablist" aria-label="Filter by status">
          {FILTERS.map((option) => (
            <button
              key={option.key}
              type="button"
              role="tab"
              aria-selected={filter === option.key}
              onClick={() => setFilter(option.key)}
              className={cn(
                'rounded-md px-2 py-1 text-xs transition-colors',
                filter === option.key
                  ? 'bg-sidebar-accent text-sidebar-accent-foreground'
                  : 'text-muted-foreground hover:bg-accent hover:text-accent-foreground',
              )}
            >
              {option.label}
            </button>
          ))}
        </div>
      </div>

      <ul className="min-h-0 flex-1 overflow-y-auto scrollbar-soft">
        {visible.length === 0 && (
          <li className="p-6 text-center text-sm text-muted-foreground">
            No {filter === 'all' ? '' : filter} conversations.
          </li>
        )}
        {visible.map((conversation) => (
          <li key={conversation.id}>
            <Link
              href={`/mail/crm/inbox?c=${encodeURIComponent(conversation.id)}`}
              aria-current={conversation.id === selectedId ? 'true' : undefined}
              className={cn(
                'flex flex-col gap-0.5 border-b border-border px-3 py-2.5 transition-colors',
                conversation.id === selectedId ? 'bg-sidebar-accent' : 'hover:bg-accent',
              )}
            >
              <span className="flex items-baseline gap-2">
                <span className="min-w-0 flex-1 truncate text-sm font-medium">
                  {conversation.contact.name}
                </span>
                <span className="shrink-0 text-[11px] text-muted-foreground">
                  {formatRelative(conversation.lastMessageAt)}
                </span>
              </span>
              <span className="flex items-center gap-2">
                <span className="min-w-0 flex-1 truncate text-xs text-muted-foreground">
                  {conversation.lastMessageText ?? 'No messages yet'}
                </span>
                {conversation.unreadCount > 0 && (
                  <Badge className="h-4 shrink-0 px-1.5 text-[10px]">
                    {conversation.unreadCount}
                  </Badge>
                )}
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </aside>
  );
}
