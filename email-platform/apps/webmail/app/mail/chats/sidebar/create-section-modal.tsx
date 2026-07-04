'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import {
  Button,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  Input,
  Label,
} from '@email-platform/ui';
import { FolderPlus } from 'lucide-react';
import { createSectionAction } from '../actions';

export interface CreateSectionModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

/** Mirrors the section-name cap enforced in the domain (`MAX_SECTION_NAME_LEN`). */
const MAX_LEN = 50;

/**
 * "Create a section" popup (Slack "Create section"), rendered in the design-system `Dialog` to match
 * `CreateChannelModal`. Collects a free-text name (unlike a channel, sections are human-labelled, not
 * slugged) and calls `createSectionAction`. On success it closes and refreshes so the new section
 * appears in the server-rendered sidebar. Resets whenever it re-opens.
 */
export function CreateSectionModal({ open, onOpenChange }: CreateSectionModalProps) {
  const router = useRouter();
  const [name, setName] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const reset = () => {
    setName('');
    setBusy(false);
    setError(null);
  };

  const handleOpenChange = (next: boolean) => {
    if (!next) reset();
    onOpenChange(next);
  };

  const trimmed = name.trim();
  const canCreate = trimmed.length > 0;

  const create = async () => {
    if (!canCreate || busy) return;
    setBusy(true);
    setError(null);
    const result = await createSectionAction(trimmed);
    setBusy(false);
    if (result.ok) {
      handleOpenChange(false);
      router.refresh();
    } else {
      setError(result.message ?? 'Could not create the section. Try a different name.');
    }
  };

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <div className="flex items-center gap-3 text-left">
            <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary">
              <FolderPlus className="size-5" aria-hidden="true" />
            </span>
            <div className="min-w-0">
              <DialogTitle className="font-serif text-xl font-normal">Create a section</DialogTitle>
              <DialogDescription className="mt-0.5">
                Group channels and DMs under a custom heading in your sidebar.
              </DialogDescription>
            </div>
          </div>
        </DialogHeader>

        <div className="space-y-2">
          <Label
            htmlFor="create-section-name"
            className="text-xs font-medium text-muted-foreground"
          >
            Name
          </Label>
          <Input
            id="create-section-name"
            autoFocus
            value={name}
            placeholder="Team"
            maxLength={MAX_LEN}
            className="h-11 text-base"
            onChange={(e) => setName(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && canCreate) {
                e.preventDefault();
                void create();
              }
            }}
          />
        </div>

        {error && <p className="text-sm text-destructive">{error}</p>}

        <DialogFooter>
          <Button type="button" disabled={!canCreate || busy} onClick={() => void create()}>
            {busy ? 'Creating…' : 'Create'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
