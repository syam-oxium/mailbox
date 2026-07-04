'use client';

import { useState } from 'react';
import {
  Button,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  Input,
  isSafeLinkUrl,
} from '@email-platform/ui';
import { addBookmarkAction } from '../actions';

export interface AddBookmarkModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  conversationId: string;
  /** Refresh the header bar after a successful add (server-rendered bookmark chips). */
  onAdded?: () => void;
}

/**
 * "Add a bookmark to this channel" modal (§4.3): a required Link field, an optional Name field revealed
 * once a link is entered, Cancel / Add. The URL is guarded client-side (`isSafeLinkUrl`) before the
 * action re-checks it at the trust boundary. Mirrors the other chat modals — our tokens, serif title.
 */
export function AddBookmarkModal({
  open,
  onOpenChange,
  conversationId,
  onAdded,
}: AddBookmarkModalProps) {
  const [url, setUrl] = useState('');
  const [label, setLabel] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const trimmedUrl = url.trim();
  const hasUrl = trimmedUrl.length > 0;
  const urlSafe = hasUrl && isSafeLinkUrl(trimmedUrl);

  const handleOpenChange = (next: boolean) => {
    if (!next) {
      setUrl('');
      setLabel('');
      setBusy(false);
      setError(null);
    }
    onOpenChange(next);
  };

  const submit = async () => {
    if (!urlSafe || busy) return;
    setBusy(true);
    setError(null);
    // Label is optional; the server falls back to the URL/host when it is blank.
    const result = await addBookmarkAction(conversationId, label.trim() || trimmedUrl, trimmedUrl);
    setBusy(false);
    if (result.ok) {
      handleOpenChange(false);
      onAdded?.();
    } else {
      setError(result.message ?? 'Could not add the bookmark.');
    }
  };

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle className="font-serif text-xl font-normal">
            Add a bookmark to this channel
          </DialogTitle>
          <DialogDescription>Pin a link to the top of the conversation.</DialogDescription>
        </DialogHeader>

        <div className="space-y-3">
          <div className="space-y-1.5">
            <label htmlFor="bookmark-url" className="text-sm font-medium">
              Link
            </label>
            <Input
              id="bookmark-url"
              autoFocus
              value={url}
              placeholder="https://example.com"
              className="h-9 text-sm"
              onChange={(e) => setUrl(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  void submit();
                }
              }}
            />
            {hasUrl && !urlSafe && (
              <p className="text-xs text-destructive">That link is not allowed.</p>
            )}
          </div>

          {hasUrl && (
            <div className="space-y-1.5">
              <label htmlFor="bookmark-label" className="text-sm font-medium">
                Name <span className="font-normal text-muted-foreground">(optional)</span>
              </label>
              <Input
                id="bookmark-label"
                value={label}
                placeholder="Ex. Project tracker"
                className="h-9 text-sm"
                onChange={(e) => setLabel(e.target.value)}
              />
            </div>
          )}
        </div>

        {error && <p className="text-sm text-destructive">{error}</p>}

        <DialogFooter>
          <Button type="button" variant="ghost" onClick={() => handleOpenChange(false)}>
            Cancel
          </Button>
          <Button type="button" disabled={!urlSafe || busy} onClick={() => void submit()}>
            {busy ? 'Adding…' : 'Add'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
