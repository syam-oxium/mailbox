'use client';

import { useMemo, useState } from 'react';
import {
  Avatar,
  AvatarFallback,
  Button,
  Checkbox,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  Input,
  cn,
} from '@email-platform/ui';
import { avatarClass } from '@app/lib/ui-helpers';
import { addMembers } from '../actions';
import type { OrgUserVM } from '../view-models';

/** 1–2 letter initials for an avatar fallback from a name. */
function initialsOf(seed: string): string {
  const parts = seed.split(/\s+/).filter(Boolean);
  const letters = parts.length > 1 ? parts[0]![0]! + parts[1]![0]! : seed.slice(0, 2);
  return letters.toUpperCase();
}

export interface AddCoworkersModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  conversationId: string;
  channelName: string;
  orgUsers: OrgUserVM[];
  /** Emails already in the channel — hidden from the pick list. */
  memberEmails: string[];
}

/**
 * "Add coworkers" modal (§2.1, §3.6 early flow): multi-pick org users (excluding current members) and
 * call `addMembers`. Slack layout, our tokens. Closes and resets on success.
 */
export function AddCoworkersModal({
  open,
  onOpenChange,
  conversationId,
  channelName,
  orgUsers,
  memberEmails,
}: AddCoworkersModalProps) {
  const [selected, setSelected] = useState<Record<string, boolean>>({});
  const [query, setQuery] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const memberSet = useMemo(
    () => new Set(memberEmails.map((e) => e.toLowerCase())),
    [memberEmails],
  );

  const candidates = useMemo(() => {
    const q = query.trim().toLowerCase();
    return orgUsers.filter(
      (u) =>
        !memberSet.has(u.email.toLowerCase()) &&
        (!q || u.name.toLowerCase().includes(q) || u.email.toLowerCase().includes(q)),
    );
  }, [orgUsers, memberSet, query]);

  const chosen = Object.keys(selected).filter((email) => selected[email]);

  const handleOpenChange = (next: boolean) => {
    if (!next) {
      setSelected({});
      setQuery('');
      setBusy(false);
      setError(null);
    }
    onOpenChange(next);
  };

  const submit = async () => {
    if (chosen.length === 0 || busy) return;
    setBusy(true);
    setError(null);
    const result = await addMembers(conversationId, chosen);
    setBusy(false);
    if (result.ok) {
      handleOpenChange(false);
    } else {
      setError(result.message ?? 'Could not add coworkers.');
    }
  };

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle className="font-serif text-xl font-normal">Add coworkers</DialogTitle>
          <DialogDescription>Add people to #{channelName}.</DialogDescription>
        </DialogHeader>

        <Input
          value={query}
          placeholder="Find a coworker"
          aria-label="Find a coworker"
          className="h-9 text-sm"
          onChange={(e) => setQuery(e.target.value)}
        />

        {candidates.length === 0 ? (
          <p className="px-1 py-2 text-sm text-muted-foreground">Everyone is already here.</p>
        ) : (
          <ul aria-label="People" className="max-h-64 space-y-0.5 overflow-auto scrollbar-soft">
            {candidates.map((u) => {
              const checked = !!selected[u.email];
              return (
                <li key={u.email}>
                  <label className="flex cursor-pointer items-center gap-2.5 rounded-md px-2 py-1.5 transition-colors hover:bg-sidebar-accent">
                    <Checkbox
                      checked={checked}
                      aria-label={`Add ${u.name}`}
                      onCheckedChange={(value) =>
                        setSelected((prev) => ({ ...prev, [u.email]: value === true }))
                      }
                    />
                    <Avatar className="size-6 shrink-0">
                      <AvatarFallback
                        className={cn('text-[10px] font-semibold', avatarClass(u.email))}
                      >
                        {initialsOf(u.name)}
                      </AvatarFallback>
                    </Avatar>
                    <span className="min-w-0 flex-1 truncate text-[13px]">{u.name}</span>
                  </label>
                </li>
              );
            })}
          </ul>
        )}

        {error && <p className="text-sm text-destructive">{error}</p>}

        <DialogFooter>
          <Button type="button" variant="ghost" onClick={() => handleOpenChange(false)}>
            Cancel
          </Button>
          <Button
            type="button"
            disabled={chosen.length === 0 || busy}
            onClick={() => void submit()}
          >
            {busy ? 'Adding…' : chosen.length > 0 ? `Add ${chosen.length}` : 'Add'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
