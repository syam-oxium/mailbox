'use client';

import { useMemo, useState } from 'react';
import {
  Button,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  Input,
  Textarea,
  cn,
} from '@email-platform/ui';
import { Hash, Lock } from 'lucide-react';
import type { ForwardTargetVM, MessageVM } from './types';

export interface ForwardMessageModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** The message being forwarded (its body shows in the read-only quote preview). Null when closed. */
  message: MessageVM | null;
  /** Channels + DMs the signed-in user can post to (§4.2 destination picker). */
  targets: ForwardTargetVM[];
  /** Perform the forward. Returns `{ ok }` in the `{ ok, message }` action envelope. */
  onForward: (
    messageId: string,
    targetConversationId: string,
    note: string,
  ) => Promise<{ ok: boolean; message?: string }>;
}

/**
 * "Forward this message" modal (§4.2): a searchable destination picker over the user's channels/DMs, a
 * read-only quote preview of the original, and an optional note. Forward is disabled until a
 * destination is chosen. Slack behaviour, our tokens (beige/serif). Closes + resets on success.
 */
export function ForwardMessageModal({
  open,
  onOpenChange,
  message,
  targets,
  onForward,
}: ForwardMessageModalProps) {
  const [query, setQuery] = useState('');
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const candidates = useMemo(() => {
    const q = query.trim().toLowerCase();
    return targets.filter((t) => !q || t.title.toLowerCase().includes(q));
  }, [targets, query]);

  const handleOpenChange = (next: boolean) => {
    if (!next) {
      setQuery('');
      setSelectedId(null);
      setNote('');
      setBusy(false);
      setError(null);
    }
    onOpenChange(next);
  };

  const submit = async () => {
    if (!message || !selectedId || busy) return;
    setBusy(true);
    setError(null);
    const result = await onForward(message.id, selectedId, note.trim());
    setBusy(false);
    if (result.ok) {
      handleOpenChange(false);
    } else {
      setError(result.message ?? 'Could not forward the message.');
    }
  };

  // A quote preview of plain text; a formatted (html) body is shown as its text content, never markup.
  const preview = message
    ? message.format === 'html'
      ? stripTags(message.body)
      : message.body
    : '';

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle className="font-serif text-xl font-normal">Forward this message</DialogTitle>
          <DialogDescription>Send a copy to another channel or person.</DialogDescription>
        </DialogHeader>

        <Input
          value={query}
          placeholder="Find a channel or person"
          aria-label="Find a destination"
          className="h-9 text-sm"
          onChange={(e) => setQuery(e.target.value)}
        />

        {candidates.length === 0 ? (
          <p className="px-1 py-2 text-sm text-muted-foreground">No destinations found.</p>
        ) : (
          <ul
            aria-label="Destinations"
            className="max-h-48 space-y-0.5 overflow-auto scrollbar-soft"
          >
            {candidates.map((t) => {
              const selected = t.id === selectedId;
              return (
                <li key={t.id}>
                  <button
                    type="button"
                    aria-pressed={selected}
                    onClick={() => setSelectedId(t.id)}
                    className={cn(
                      'flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left text-[13px] transition-colors',
                      selected ? 'bg-primary/10 text-foreground' : 'hover:bg-sidebar-accent',
                    )}
                  >
                    {t.kind === 'channel' ? (
                      <Hash
                        className="size-3.5 shrink-0 text-muted-foreground"
                        aria-hidden="true"
                      />
                    ) : (
                      <Lock
                        className="size-3.5 shrink-0 text-muted-foreground"
                        aria-hidden="true"
                      />
                    )}
                    <span className="min-w-0 flex-1 truncate">
                      {t.kind === 'channel' ? `#${t.title}` : t.title}
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
        )}

        <div className="space-y-2">
          <label htmlFor="forward-note" className="sr-only">
            Add a note
          </label>
          <Textarea
            id="forward-note"
            value={note}
            rows={2}
            placeholder="Add a note (optional)"
            className="text-sm"
            onChange={(e) => setNote(e.target.value)}
          />
          <blockquote className="rounded-md border-l-2 border-border bg-muted/40 px-3 py-2 text-xs text-muted-foreground">
            <span className="line-clamp-4 whitespace-pre-wrap break-words">
              {preview || 'This message has no text.'}
            </span>
          </blockquote>
        </div>

        {error && <p className="text-sm text-destructive">{error}</p>}

        <DialogFooter>
          <Button type="button" variant="ghost" onClick={() => handleOpenChange(false)}>
            Cancel
          </Button>
          <Button type="button" disabled={!selectedId || busy} onClick={() => void submit()}>
            {busy ? 'Forwarding…' : 'Forward'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/** Reduce an already-sanitized HTML body to its text content for the read-only quote preview. */
function stripTags(html: string): string {
  return html.replace(/<[^>]*>/g, '');
}
