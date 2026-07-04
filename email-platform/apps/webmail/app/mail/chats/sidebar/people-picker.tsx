'use client';

import { useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import {
  Avatar,
  AvatarFallback,
  Input,
  Popover,
  PopoverContent,
  PopoverTrigger,
  cn,
} from '@email-platform/ui';
import { Plus } from 'lucide-react';
import { avatarClass } from '@app/lib/ui-helpers';
import { startDm } from '../actions';
import type { OrgUserVM } from '../view-models';

/** 1–2 letter initials for an avatar fallback from a name. */
function initialsOf(seed: string): string {
  const parts = seed.split(/\s+/).filter(Boolean);
  const letters = parts.length > 1 ? parts[0]![0]! + parts[1]![0]! : seed.slice(0, 2);
  return letters.toUpperCase();
}

export interface PeoplePickerProps {
  orgUsers: OrgUserVM[];
}

/**
 * The Direct-messages section's '+' picker: a Popover listing the org roster with a filter box.
 * Picking a user calls `startDm` (find-or-create) and routes to the DM. Slack layout, our tokens.
 */
export function PeoplePicker({ orgUsers }: PeoplePickerProps) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [busy, setBusy] = useState(false);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return orgUsers;
    return orgUsers.filter(
      (u) => u.name.toLowerCase().includes(q) || u.email.toLowerCase().includes(q),
    );
  }, [orgUsers, query]);

  const start = async (email: string) => {
    if (busy) return;
    setBusy(true);
    const result = await startDm(email);
    setBusy(false);
    if (result.ok && result.id) {
      setOpen(false);
      setQuery('');
      router.push(`/mail/chats?c=${encodeURIComponent(result.id)}`);
    }
  };

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger
        aria-label="New message"
        className="flex size-5 items-center justify-center rounded text-muted-foreground transition-colors hover:bg-sidebar-accent hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
      >
        <Plus className="size-4" aria-hidden="true" />
      </PopoverTrigger>
      <PopoverContent align="end" className="w-64 p-2">
        <Input
          autoFocus
          value={query}
          placeholder="Find a coworker"
          aria-label="Find a coworker"
          className="mb-2 h-8 text-sm"
          onChange={(e) => setQuery(e.target.value)}
        />
        {filtered.length === 0 ? (
          <p className="px-2 py-1.5 text-xs text-muted-foreground">No coworkers to message.</p>
        ) : (
          <ul aria-label="People" className="max-h-64 overflow-auto scrollbar-soft">
            {filtered.map((u) => (
              <li key={u.email}>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void start(u.email)}
                  className="flex w-full items-center gap-2 rounded px-2 py-1.5 text-left transition-colors hover:bg-sidebar-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-60"
                >
                  <Avatar className="size-6 shrink-0">
                    <AvatarFallback
                      className={cn('text-[10px] font-semibold', avatarClass(u.email))}
                    >
                      {initialsOf(u.name)}
                    </AvatarFallback>
                  </Avatar>
                  <span className="min-w-0 flex-1 truncate text-[13px]">{u.name}</span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </PopoverContent>
    </Popover>
  );
}
