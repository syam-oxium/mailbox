'use client';

import { useEffect, useId, useState } from 'react';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
  Button,
  Input,
  Label,
  isSafeLinkUrl,
} from '@email-platform/ui';

/**
 * A small dialog for inserting a link: a URL field (required, validated) and an optional display
 * text. Uses our `Dialog` primitive, which focus-traps and restores focus on close. Rejects unsafe
 * URL schemes (javascript:, data:, …) via the shared `isSafeLinkUrl` guard so a bad scheme never
 * reaches the composer. `initialText` seeds the text field from the current textarea selection.
 */
export interface LinkDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Selected text at the time the dialog opened, used as the default display text. */
  initialText?: string;
  /** Insert the link with a (validated) URL and optional display text. */
  onInsert: (url: string, text: string) => void;
}

export function LinkDialog({ open, onOpenChange, initialText = '', onInsert }: LinkDialogProps) {
  const [url, setUrl] = useState('');
  const [text, setText] = useState(initialText);
  const [error, setError] = useState<string | null>(null);
  const urlId = useId();
  const textId = useId();

  // Reset the fields whenever the dialog (re)opens so a stale URL never lingers between insertions.
  useEffect(() => {
    if (open) {
      setUrl('');
      setText(initialText);
      setError(null);
    }
  }, [open, initialText]);

  const submit = () => {
    const trimmed = url.trim();
    if (!trimmed) {
      setError('Enter a URL.');
      return;
    }
    if (!isSafeLinkUrl(trimmed)) {
      setError('That URL scheme is not allowed.');
      return;
    }
    onInsert(trimmed, text.trim());
    onOpenChange(false);
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-sm">
        <DialogHeader>
          <DialogTitle>Insert link</DialogTitle>
          <DialogDescription>Add a URL and optional display text.</DialogDescription>
        </DialogHeader>
        <form
          className="space-y-3"
          onSubmit={(e) => {
            e.preventDefault();
            submit();
          }}
        >
          <div className="space-y-1.5">
            <Label htmlFor={urlId}>URL</Label>
            <Input
              id={urlId}
              autoFocus
              value={url}
              placeholder="https://example.com"
              inputMode="url"
              onChange={(e) => {
                setUrl(e.target.value);
                if (error) setError(null);
              }}
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor={textId}>Text (optional)</Label>
            <Input
              id={textId}
              value={text}
              placeholder="Link text"
              onChange={(e) => setText(e.target.value)}
            />
          </div>
          {error && (
            <p role="alert" className="text-sm text-destructive">
              {error}
            </p>
          )}
          <DialogFooter>
            <Button type="button" variant="ghost" onClick={() => onOpenChange(false)}>
              Cancel
            </Button>
            <Button type="submit">Insert link</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
