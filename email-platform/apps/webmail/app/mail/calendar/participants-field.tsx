'use client';

import { useState } from 'react';
import { Avatar, AvatarFallback, Input } from '@email-platform/ui';
import { X } from 'lucide-react';

/**
 * Participants field for the event editor: an "Add participant" email input (Enter commits) plus a
 * row per attendee (avatar initial + email + remove). The organizer row is marked and cannot be
 * removed. This component is controlled — every add/remove calls `onChange` with the next attendee
 * list so the editor can persist via `onSave({ attendees })`.
 */

export interface Participant {
  email: string;
  partstat: string;
}

export interface ParticipantsFieldProps {
  attendees: Participant[];
  /** The organizer's address; that row is labelled and not removable. */
  organizer?: string;
  onChange: (attendees: Participant[]) => void;
}

/** Minimal, deliberately conservative email shape check (matches the recipient-field guard). */
export function isValidEmail(value: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value.trim());
}

/** Uppercase first character of an address for the avatar fallback. */
function initialOf(email: string): string {
  return email.trim().charAt(0).toUpperCase() || '?';
}

export function ParticipantsField({ attendees, organizer, onChange }: ParticipantsFieldProps) {
  const [draft, setDraft] = useState('');
  const [error, setError] = useState<string | null>(null);

  const commit = () => {
    const email = draft.trim().toLowerCase();
    if (email === '') return;
    if (!isValidEmail(email)) {
      setError('Enter a valid email address.');
      return;
    }
    if (attendees.some((a) => a.email.toLowerCase() === email)) {
      // Silently ignore duplicates, matching recipient chips.
      setDraft('');
      setError(null);
      return;
    }
    onChange([...attendees, { email, partstat: 'NEEDS-ACTION' }]);
    setDraft('');
    setError(null);
  };

  const remove = (email: string) =>
    onChange(attendees.filter((a) => a.email.toLowerCase() !== email.toLowerCase()));

  return (
    <div className="grid gap-2">
      <Input
        type="email"
        aria-label="Add participant"
        placeholder="Add participant"
        value={draft}
        aria-invalid={error !== null}
        onChange={(e) => {
          setDraft(e.target.value);
          if (error) setError(null);
        }}
        onKeyDown={(e) => {
          if (e.key === 'Enter') {
            e.preventDefault();
            commit();
          }
        }}
        onBlur={commit}
      />
      {error && (
        <p role="alert" className="text-xs text-destructive">
          {error}
        </p>
      )}

      {attendees.length > 0 && (
        <ul aria-label="Participants" className="grid gap-1">
          {attendees.map((attendee) => {
            const isOrganizer =
              organizer !== undefined && attendee.email.toLowerCase() === organizer.toLowerCase();
            return (
              <li
                key={attendee.email}
                className="flex items-center gap-2 rounded-lg px-1 py-1 text-sm"
              >
                <Avatar className="size-7 shrink-0">
                  <AvatarFallback className="bg-highlight/40 text-xs text-highlight-foreground">
                    {initialOf(attendee.email)}
                  </AvatarFallback>
                </Avatar>
                <span className="min-w-0 flex-1 truncate">{attendee.email}</span>
                {isOrganizer ? (
                  <span className="shrink-0 text-xs text-muted-foreground">Organizer</span>
                ) : (
                  <button
                    type="button"
                    aria-label={`Remove ${attendee.email}`}
                    onClick={() => remove(attendee.email)}
                    className="flex size-6 shrink-0 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-accent hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  >
                    <X className="size-3.5" aria-hidden="true" />
                  </button>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
