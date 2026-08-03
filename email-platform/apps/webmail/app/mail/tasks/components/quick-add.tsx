'use client';

import { useState, useTransition } from 'react';
import { cn, Input } from '@email-platform/ui';
import { Plus } from 'lucide-react';
import type { CreateItemInput } from '../work-lib';
import { createItemAction } from '../work-actions';
import { useWork } from './work-context';

/**
 * Inline "+ New item" affordance used at the foot of list groups and board columns. The preset
 * carries the group's value (state, priority, assignee…) so items land in the bucket they were
 * added from.
 */
export function QuickAdd({
  preset,
  compact,
  placeholder = 'New work item…',
}: {
  preset: CreateItemInput;
  compact?: boolean;
  placeholder?: string;
}) {
  const { project, refresh } = useWork();
  const [open, setOpen] = useState(false);
  const [title, setTitle] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  const submit = () => {
    const trimmed = title.trim();
    if (!trimmed) return;
    startTransition(async () => {
      const result = await createItemAction(project.id, { ...preset, title: trimmed });
      if (result.ok) {
        setTitle('');
        setError(null);
        refresh();
      } else {
        setError(result.message ?? 'Something went wrong.');
      }
    });
  };

  if (!open) {
    return (
      <button
        type="button"
        onClick={() => setOpen(true)}
        className={cn(
          'inline-flex items-center gap-1.5 rounded-md px-2 py-1.5 text-xs text-muted-foreground transition-colors hover:bg-accent hover:text-foreground',
          compact ? 'w-full justify-start' : '',
        )}
      >
        <Plus className="size-3.5" aria-hidden="true" />
        New item
      </button>
    );
  }

  return (
    <div className="space-y-1 p-1">
      <Input
        autoFocus
        value={title}
        disabled={pending}
        placeholder={placeholder}
        onChange={(e) => setTitle(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Enter') submit();
          if (e.key === 'Escape') {
            setOpen(false);
            setTitle('');
            setError(null);
          }
        }}
        onBlur={() => {
          if (!title.trim()) setOpen(false);
        }}
        className="h-8 text-sm"
        aria-label="New work item title"
      />
      {error && <p className="px-1 text-xs text-destructive">{error}</p>}
    </div>
  );
}
