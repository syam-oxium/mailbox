'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { Button, Input, Popover, PopoverContent, PopoverTrigger } from '@email-platform/ui';
import { MoreHorizontal, Pencil, Trash2 } from 'lucide-react';
import { renameSectionAction, deleteSectionAction } from '../actions';
import type { SidebarSectionVM } from '../view-models';

export interface SectionMenuProps {
  section: SidebarSectionVM;
}

/** Mirrors the section-name cap enforced in the domain (`MAX_SECTION_NAME_LEN`). */
const MAX_LEN = 50;

/**
 * The "..." overflow menu on a custom section header: rename (inline input) or delete. Rendered in a
 * `Popover` (consistent with the DM people-picker). Rename submits `renameSectionAction`; delete
 * submits `deleteSectionAction` (the service moves the section's conversations back to their default
 * group). Both refresh the server-rendered sidebar on success. Accessible: labelled trigger + inputs.
 */
export function SectionMenu({ section }: SectionMenuProps) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [renaming, setRenaming] = useState(false);
  const [name, setName] = useState(section.name);
  const [busy, setBusy] = useState(false);

  const reset = () => {
    setRenaming(false);
    setName(section.name);
    setBusy(false);
  };

  const handleOpenChange = (next: boolean) => {
    if (!next) reset();
    setOpen(next);
  };

  const trimmed = name.trim();

  const rename = async () => {
    if (!trimmed || busy) return;
    setBusy(true);
    const result = await renameSectionAction(section.id, trimmed);
    setBusy(false);
    if (result.ok) {
      handleOpenChange(false);
      router.refresh();
    }
  };

  const remove = async () => {
    if (busy) return;
    setBusy(true);
    const result = await deleteSectionAction(section.id);
    setBusy(false);
    if (result.ok) {
      handleOpenChange(false);
      router.refresh();
    }
  };

  return (
    <Popover open={open} onOpenChange={handleOpenChange}>
      <PopoverTrigger
        aria-label={`Section options for ${section.name}`}
        className="flex size-5 items-center justify-center rounded text-muted-foreground opacity-0 transition-colors hover:bg-sidebar-accent hover:text-foreground focus-visible:opacity-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring group-hover/section-head:opacity-100 data-[state=open]:opacity-100"
      >
        <MoreHorizontal className="size-4" aria-hidden="true" />
      </PopoverTrigger>
      <PopoverContent align="end" className="w-56 p-2">
        {renaming ? (
          <div className="space-y-2">
            <Input
              autoFocus
              value={name}
              aria-label="Section name"
              maxLength={MAX_LEN}
              className="h-8 text-sm"
              onChange={(e) => setName(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && trimmed) {
                  e.preventDefault();
                  void rename();
                }
              }}
            />
            <div className="flex justify-end gap-2">
              <Button type="button" variant="ghost" size="sm" onClick={() => setRenaming(false)}>
                Cancel
              </Button>
              <Button
                type="button"
                size="sm"
                disabled={!trimmed || busy}
                onClick={() => void rename()}
              >
                Save
              </Button>
            </div>
          </div>
        ) : (
          <ul className="space-y-0.5" aria-label={`Options for ${section.name}`}>
            <li>
              <button
                type="button"
                onClick={() => setRenaming(true)}
                className="flex w-full items-center gap-2 rounded px-2 py-1.5 text-left text-sm transition-colors hover:bg-sidebar-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <Pencil className="size-4 text-muted-foreground" aria-hidden="true" />
                Rename section
              </button>
            </li>
            <li>
              <button
                type="button"
                disabled={busy}
                onClick={() => void remove()}
                className="flex w-full items-center gap-2 rounded px-2 py-1.5 text-left text-sm text-destructive transition-colors hover:bg-destructive/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-60"
              >
                <Trash2 className="size-4" aria-hidden="true" />
                Delete section
              </button>
            </li>
          </ul>
        )}
      </PopoverContent>
    </Popover>
  );
}
