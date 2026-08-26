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
  Label,
  Textarea,
} from '@email-platform/ui';
import { CalendarClock } from 'lucide-react';
import { createEventAttachmentAction } from '../actions';

/** What the composer needs to turn the created event into a ready-to-send draft chip. */
export interface EventDraftPayload {
  token: string;
  filename: string;
  contentType: string;
  size: number;
}

export interface EventComposeModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** The conversation the event will be attached to (scopes the signed upload token). */
  conversationId: string;
  /** Called with the signed upload token once the event is created, so the composer can attach it. */
  onCreated: (payload: EventDraftPayload) => void;
}

/** Default event length (minutes) applied to the end time when the user sets a start. */
const DEFAULT_DURATION_MIN = 30;

/** Add minutes to a `datetime-local` value ("YYYY-MM-DDTHH:mm"), returning the same local format. */
function addMinutesLocal(local: string, minutes: number): string {
  const d = new Date(local);
  if (Number.isNaN(d.getTime())) return '';
  d.setMinutes(d.getMinutes() + minutes);
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`;
}

/** Convert a `datetime-local` value to an ISO-8601 instant, or null when it doesn't parse. */
function toIso(local: string): string | null {
  const d = new Date(local);
  return Number.isNaN(d.getTime()) ? null : d.toISOString();
}

/**
 * "Create an event" popup (S9), rendered in the design-system `Dialog` like the Create-channel modal.
 * Collects a title, start/end (end defaults to start + 30 min), an optional location/meeting link,
 * optional notes and optional guests, then calls `createEventAttachmentAction` — which validates +
 * serializes the `.ics` server-side and returns a signed upload token. The token is handed back via
 * `onCreated` so the event attaches through the same draft→send path as a file. Resets on close.
 */
export function EventComposeModal({
  open,
  onOpenChange,
  conversationId,
  onCreated,
}: EventComposeModalProps) {
  const [title, setTitle] = useState('');
  const [start, setStart] = useState('');
  const [end, setEnd] = useState('');
  const [location, setLocation] = useState('');
  const [notes, setNotes] = useState('');
  const [guests, setGuests] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const reset = () => {
    setTitle('');
    setStart('');
    setEnd('');
    setLocation('');
    setNotes('');
    setGuests('');
    setBusy(false);
    setError(null);
  };

  const handleOpenChange = (next: boolean) => {
    if (!next) reset();
    onOpenChange(next);
  };

  /** When the start changes, keep the end at least the default duration ahead (or seed it if empty). */
  const onStartChange = (value: string) => {
    setStart(value);
    if (value && (!end || new Date(end).getTime() <= new Date(value).getTime())) {
      setEnd(addMinutesLocal(value, DEFAULT_DURATION_MIN));
    }
  };

  const canCreate = useMemo(() => {
    if (title.trim() === '' || !start || !end) return false;
    const s = new Date(start).getTime();
    const e = new Date(end).getTime();
    return Number.isFinite(s) && Number.isFinite(e) && e >= s;
  }, [title, start, end]);

  const create = async () => {
    if (!canCreate || busy) return;
    const startIso = toIso(start);
    const endIso = toIso(end);
    if (!startIso || !endIso) {
      setError('Add a valid start and end time.');
      return;
    }
    setBusy(true);
    setError(null);
    const result = await createEventAttachmentAction(conversationId, {
      title,
      startIso,
      endIso,
      location,
      notes,
      guests,
    });
    setBusy(false);
    if (
      result.ok &&
      result.token &&
      result.filename &&
      result.contentType &&
      typeof result.size === 'number'
    ) {
      onCreated({
        token: result.token,
        filename: result.filename,
        contentType: result.contentType,
        size: result.size,
      });
      handleOpenChange(false);
    } else {
      setError(result.message ?? 'Could not create the event.');
    }
  };

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <div className="flex items-center gap-3 text-left">
            <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary">
              <CalendarClock className="size-5" aria-hidden="true" />
            </span>
            <div className="min-w-0">
              <DialogTitle className="font-serif text-xl font-normal">Create an event</DialogTitle>
              <DialogDescription className="mt-0.5">
                Share a calendar invite in this conversation.
              </DialogDescription>
            </div>
          </div>
        </DialogHeader>

        <div className="space-y-4">
          <div className="space-y-1.5">
            <Label htmlFor="event-title" className="text-xs font-medium text-muted-foreground">
              Title
            </Label>
            <Input
              id="event-title"
              autoFocus
              value={title}
              placeholder="Team sync"
              maxLength={200}
              onChange={(e) => setTitle(e.target.value)}
            />
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="event-start" className="text-xs font-medium text-muted-foreground">
                Starts
              </Label>
              <Input
                id="event-start"
                type="datetime-local"
                value={start}
                onChange={(e) => onStartChange(e.target.value)}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="event-end" className="text-xs font-medium text-muted-foreground">
                Ends
              </Label>
              <Input
                id="event-end"
                type="datetime-local"
                value={end}
                min={start || undefined}
                onChange={(e) => setEnd(e.target.value)}
              />
            </div>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="event-location" className="text-xs font-medium text-muted-foreground">
              Location or meeting link{' '}
              <span className="font-normal text-muted-foreground/70">(optional)</span>
            </Label>
            <Input
              id="event-location"
              value={location}
              placeholder="https://meet.example.com/… or Room 4B"
              onChange={(e) => setLocation(e.target.value)}
            />
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="event-notes" className="text-xs font-medium text-muted-foreground">
              Notes <span className="font-normal text-muted-foreground/70">(optional)</span>
            </Label>
            <Textarea
              id="event-notes"
              value={notes}
              rows={2}
              placeholder="Agenda, what to bring…"
              className="text-sm"
              onChange={(e) => setNotes(e.target.value)}
            />
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="event-guests" className="text-xs font-medium text-muted-foreground">
              Guests <span className="font-normal text-muted-foreground/70">(optional)</span>
            </Label>
            <Input
              id="event-guests"
              value={guests}
              placeholder="alex@acme.com, sam@acme.com"
              onChange={(e) => setGuests(e.target.value)}
            />
          </div>
        </div>

        {error && <p className="text-sm text-destructive">{error}</p>}

        <DialogFooter className="gap-2 sm:justify-end">
          <Button type="button" variant="ghost" onClick={() => handleOpenChange(false)}>
            Cancel
          </Button>
          <Button type="button" disabled={!canCreate || busy} onClick={() => void create()}>
            {busy ? 'Creating…' : 'Add event'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
