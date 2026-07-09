'use client';

import { useState } from 'react';
import { Button, Input, Label, Switch, Textarea } from '@email-platform/ui';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@email-platform/ui/alert-dialog';
import { Popover, PopoverTrigger, PopoverContent } from '@email-platform/ui/popover';
import { NativeSelect } from '@email-platform/ui/native-select';
import {
  DropdownMenu,
  DropdownMenuTrigger,
  DropdownMenuContent,
  DropdownMenuItem,
} from '@email-platform/ui/dropdown-menu';
import { X, MoreHorizontal, Repeat, Clock, MapPin, Send, Trash2 } from 'lucide-react';
import { RepeatEditor, describeRRule } from './repeat-editor';
import { ParticipantsField, type Participant } from './participants-field';
import { DatePicker } from './date-picker';
import { TimePicker } from './time-picker';
import { toTimeInput, toDateInput, fromDateAndTime, durationHint } from './event-datetime';

/**
 * Right-panel event editor (Cron-style "Event" layout, rebuilt in our design system). Presentational
 * and fully controlled: it never talks to the calendar service, it just calls the `onSave` /
 * `onDelete` / `onSendInvite` / `onClose` callbacks the calendar view supplies. Each field edit
 * emits the smallest `Partial<EventVM>` patch it can, so the view can persist incrementally.
 *
 * Recurrence guard: when the event has an `rrule`, every save and delete first asks the user whether
 * the change applies to "This event" or "All events" and forwards the chosen scope. Non-recurring
 * events save/delete straight through with no scope.
 */

export interface EventVM {
  id: string;
  title: string;
  start: string;
  end: string;
  allDay: boolean;
  location?: string;
  description?: string;
  rrule?: string | null;
  attendees: { email: string; partstat: string }[];
  reminderMinutes: number[];
  calendarId: string;
  /** The organizer's address — its participant row is labelled and cannot be removed. */
  organizer?: string;
  /** Read-only overlay event from a connected external calendar — not editable/selectable. */
  readOnly?: boolean;
  /** UI colour token for the grid block (defaults to the primary calendar colour). */
  color?: string;
}

export interface EventEditorProps {
  event: EventVM;
  timeZones: string[];
  onSave: (patch: Partial<EventVM>, scope?: 'single' | 'all') => void;
  onDelete: (scope?: 'single' | 'all') => void;
  onClose: () => void;
  onSendInvite: () => void;
}

const REMINDER_OPTIONS: { value: number; label: string }[] = [
  { value: 0, label: 'At time of event' },
  { value: 5, label: '5 minutes before' },
  { value: 10, label: '10 minutes before' },
  { value: 15, label: '15 minutes before' },
  { value: 30, label: '30 minutes before' },
  { value: 60, label: '1 hour before' },
  { value: 1440, label: '1 day before' },
];

/** A save/delete that is waiting on the recurring-scope choice. */
type PendingAction = { kind: 'save'; patch: Partial<EventVM> } | { kind: 'delete' };

export function EventEditor({
  event,
  timeZones,
  onSave,
  onDelete,
  onClose,
  onSendInvite,
}: EventEditorProps): JSX.Element {
  const [title, setTitle] = useState(event.title);
  const [pending, setPending] = useState<PendingAction | null>(null);
  const isRecurring = Boolean(event.rrule);

  /** Route a save through the scope dialog when recurring, otherwise persist directly. */
  const save = (patch: Partial<EventVM>) => {
    if (isRecurring) setPending({ kind: 'save', patch });
    else onSave(patch);
  };

  const requestDelete = () => {
    if (isRecurring) setPending({ kind: 'delete' });
    else onDelete();
  };

  const resolveScope = (scope: 'single' | 'all') => {
    if (!pending) return;
    if (pending.kind === 'save') onSave(pending.patch, scope);
    else onDelete(scope);
    setPending(null);
  };

  const commitTitle = () => {
    const next = title.trim();
    if (next !== event.title) save({ title: next });
  };

  const changeTime = (nextStartIso: string, nextEndIso: string) => {
    save({ start: nextStartIso, end: nextEndIso });
  };

  const repeatSummary = describeRRule(event.rrule);

  return (
    <div
      role="dialog"
      aria-label="Event editor"
      className="flex h-full w-full flex-col border-l border-border bg-card"
    >
      {/* Header */}
      <div className="flex items-center justify-between border-b border-border px-4 py-3">
        <span className="text-sm font-medium text-muted-foreground">Event</span>
        <div className="flex items-center gap-1">
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button variant="ghost" size="icon-sm" aria-label="More options">
                <MoreHorizontal aria-hidden="true" />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              <DropdownMenuItem
                onSelect={requestDelete}
                className="text-destructive focus:text-destructive"
              >
                <Trash2 aria-hidden="true" />
                Delete
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
          <Button variant="ghost" size="icon-sm" aria-label="Close" onClick={onClose}>
            <X aria-hidden="true" />
          </Button>
        </div>
      </div>

      <div className="flex-1 space-y-5 overflow-y-auto scrollbar-soft px-4 py-4">
        {/* Title */}
        <Input
          aria-label="Event title"
          placeholder="Add title"
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          onBlur={commitTitle}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault();
              commitTitle();
            }
          }}
          className="h-11 border-0 bg-transparent px-0 font-serif text-2xl shadow-none focus-visible:ring-0"
        />

        {/* Time / date row */}
        {!event.allDay && (
          <div className="grid gap-2">
            <span className="flex items-center gap-1.5 text-xs text-muted-foreground">
              <Clock className="size-3.5" aria-hidden="true" />
              {durationHint(event.start, event.end)}
            </span>
            <div className="flex flex-wrap items-center gap-2">
              <TimePicker
                ariaLabel="Start time"
                value={toTimeInput(event.start)}
                onChange={(nextTime) =>
                  changeTime(
                    fromDateAndTime(toDateInput(event.start), nextTime),
                    // Keep the duration constant by shifting the end by the same delta.
                    new Date(
                      new Date(fromDateAndTime(toDateInput(event.start), nextTime)).getTime() +
                        (new Date(event.end).getTime() - new Date(event.start).getTime()),
                    ).toISOString(),
                  )
                }
              />
              <span className="text-muted-foreground">–</span>
              <TimePicker
                ariaLabel="End time"
                value={toTimeInput(event.end)}
                onChange={(nextTime) =>
                  changeTime(event.start, fromDateAndTime(toDateInput(event.end), nextTime))
                }
              />
              <DatePicker
                ariaLabel="Event date"
                value={toDateInput(event.start)}
                onChange={(nextDate) => {
                  const nextStart = fromDateAndTime(nextDate, toTimeInput(event.start));
                  const nextEnd = fromDateAndTime(nextDate, toTimeInput(event.end));
                  changeTime(nextStart, nextEnd);
                }}
              />
            </div>
          </div>
        )}

        {/* Chips / toggles */}
        <div className="grid gap-3">
          <div className="flex items-center justify-between">
            <Label htmlFor="event-all-day" className="text-sm font-normal">
              All day
            </Label>
            <Switch
              id="event-all-day"
              checked={event.allDay}
              onCheckedChange={(checked) => save({ allDay: checked })}
            />
          </div>

          {/* Timezone is a display concern of the week grid (add/remove zone columns there); shown here
              read-only as the event's primary zone rather than a misleading no-op picker. */}
          <div className="grid gap-1.5">
            <Label className="text-xs text-muted-foreground">Time zone</Label>
            <p className="rounded-md border border-input bg-muted/40 px-2.5 py-1.5 text-sm text-muted-foreground">
              {timeZones[0]}
            </p>
          </div>

          <div className="flex items-center justify-between gap-2">
            <span className="flex items-center gap-1.5 text-sm">
              <Repeat className="size-4 text-muted-foreground" aria-hidden="true" />
              {repeatSummary || 'Does not repeat'}
            </span>
            <Popover>
              <PopoverTrigger asChild>
                <Button variant="outline" size="sm" aria-label="Edit repeat">
                  Repeat
                </Button>
              </PopoverTrigger>
              <PopoverContent align="end" className="w-72">
                <RepeatEditor rrule={event.rrule} onChange={(rrule) => save({ rrule })} />
              </PopoverContent>
            </Popover>
          </div>
        </div>

        {/* Participants */}
        <div className="grid gap-2">
          <span className="text-xs font-medium text-muted-foreground">Participants</span>
          <ParticipantsField
            attendees={event.attendees}
            {...(event.organizer ? { organizer: event.organizer } : {})}
            onChange={(attendees: Participant[]) => save({ attendees })}
          />
        </div>

        {/* Location */}
        <div className="grid gap-1.5">
          <Label htmlFor="event-location" className="text-xs text-muted-foreground">
            Location
          </Label>
          <div className="relative">
            <MapPin
              className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground"
              aria-hidden="true"
            />
            <Input
              id="event-location"
              placeholder="Add location"
              defaultValue={event.location ?? ''}
              onBlur={(e) => {
                if (e.target.value !== (event.location ?? '')) save({ location: e.target.value });
              }}
              className="pl-9"
            />
          </div>
        </div>

        {/* Description */}
        <div className="grid gap-1.5">
          <Label htmlFor="event-description" className="text-xs text-muted-foreground">
            Description
          </Label>
          <Textarea
            id="event-description"
            placeholder="Add description"
            defaultValue={event.description ?? ''}
            onBlur={(e) => {
              if (e.target.value !== (event.description ?? ''))
                save({ description: e.target.value });
            }}
            rows={3}
          />
        </div>

        {/* Reminders */}
        <div className="grid gap-1.5">
          <Label htmlFor="event-reminder" className="text-xs text-muted-foreground">
            Reminder
          </Label>
          <NativeSelect
            id="event-reminder"
            aria-label="Reminder"
            value={String(event.reminderMinutes[0] ?? 10)}
            onChange={(e) => save({ reminderMinutes: [Number(e.target.value)] })}
          >
            {REMINDER_OPTIONS.map((opt) => (
              <option key={opt.value} value={opt.value}>
                {opt.label}
              </option>
            ))}
          </NativeSelect>
        </div>
      </div>

      {/* Footer actions */}
      <div className="flex items-center justify-between gap-2 border-t border-border px-4 py-3">
        <Button variant="ghost" size="sm" onClick={requestDelete} className="text-destructive">
          <Trash2 aria-hidden="true" />
          Delete
        </Button>
        {event.attendees.length > 0 && (
          <Button size="sm" onClick={onSendInvite}>
            <Send aria-hidden="true" />
            Send invite
          </Button>
        )}
      </div>

      {/* Recurring scope dialog — shown for any save/delete on a recurring event. */}
      <AlertDialog open={pending !== null} onOpenChange={(open) => !open && setPending(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              {pending?.kind === 'delete' ? 'Delete recurring event' : 'Edit recurring event'}
            </AlertDialogTitle>
            <AlertDialogDescription>
              This is a recurring event. Apply this{' '}
              {pending?.kind === 'delete' ? 'deletion' : 'change'} to just this occurrence or the
              whole series?
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction onClick={() => resolveScope('single')}>This event</AlertDialogAction>
            <AlertDialogAction onClick={() => resolveScope('all')}>All events</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
