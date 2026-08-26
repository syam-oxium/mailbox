'use client';

import { useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { cn } from '@email-platform/ui';
import { CalendarClock, Check, HelpCircle, MapPin, Users, Video, X } from 'lucide-react';
import { respondToInvite, type InviteResponse } from '@app/lib/calendar-invite-actions';
import type { CalendarInviteVM, InviteGuestVM } from '@app/lib/calendar-invite';

/** Short human label for an attendee's participation status. */
const PARTSTAT_LABEL: Record<string, string> = {
  ACCEPTED: 'Yes',
  DECLINED: 'No',
  TENTATIVE: 'Maybe',
  'NEEDS-ACTION': 'Awaiting',
};

const RSVP_OPTIONS: {
  value: InviteResponse;
  partstat: string;
  label: string;
  Icon: typeof Check;
}[] = [
  { value: 'yes', partstat: 'ACCEPTED', label: 'Yes', Icon: Check },
  { value: 'maybe', partstat: 'TENTATIVE', label: 'Maybe', Icon: HelpCircle },
  { value: 'no', partstat: 'DECLINED', label: 'No', Icon: X },
];

/** Format the invite's date/time range in the viewer's locale/zone (client-only → suppress SSR diff). */
function formatWhen(invite: CalendarInviteVM): string {
  const start = new Date(invite.startIso);
  const end = new Date(invite.endIso);
  const dateOpts: Intl.DateTimeFormatOptions = {
    weekday: 'short',
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  };
  if (invite.allDay) {
    // All-day DTEND is the exclusive next-midnight; show the inclusive final day.
    const lastDay = new Date(end.getTime() - 1);
    const startStr = start.toLocaleDateString(undefined, dateOpts);
    const endStr = lastDay.toLocaleDateString(undefined, dateOpts);
    return startStr === endStr ? `${startStr} · All day` : `${startStr} – ${endStr} · All day`;
  }
  const timeOpts: Intl.DateTimeFormatOptions = { hour: 'numeric', minute: '2-digit' };
  const endTimeOpts: Intl.DateTimeFormatOptions = { ...timeOpts, timeZoneName: 'short' };
  const dateStr = start.toLocaleDateString(undefined, dateOpts);
  const startTime = start.toLocaleTimeString(undefined, timeOpts);
  if (start.toDateString() === end.toDateString()) {
    return `${dateStr} · ${startTime} – ${end.toLocaleTimeString(undefined, endTimeOpts)}`;
  }
  return `${dateStr} ${startTime} – ${end.toLocaleString(undefined, { ...dateOpts, ...endTimeOpts })}`;
}

function initials(guest: InviteGuestVM): string {
  const base = guest.name?.trim() || guest.email;
  return base.slice(0, 2).toUpperCase();
}

function GuestRow({ guest }: { guest: InviteGuestVM }) {
  return (
    <li className="flex items-center gap-2.5">
      <span className="grid size-7 shrink-0 place-items-center rounded-full bg-secondary text-[10px] font-semibold text-muted-foreground">
        {initials(guest)}
      </span>
      <span className="min-w-0 flex-1 truncate text-sm">
        {guest.name ? (
          <>
            {guest.name} <span className="text-muted-foreground">&lt;{guest.email}&gt;</span>
          </>
        ) : (
          guest.email
        )}
        {guest.isOrganizer && (
          <span className="ml-1 text-xs text-muted-foreground">· Organizer</span>
        )}
        {guest.isYou && <span className="ml-1 text-xs font-medium text-primary">· You</span>}
      </span>
      <span
        className={cn(
          'shrink-0 rounded-full px-2 py-0.5 text-[10px] font-medium',
          guest.partstat === 'ACCEPTED' && 'bg-success/15 text-success',
          guest.partstat === 'DECLINED' && 'bg-destructive/15 text-destructive',
          guest.partstat === 'TENTATIVE' && 'bg-warning/15 text-warning',
          guest.partstat === 'NEEDS-ACTION' && 'bg-secondary text-muted-foreground',
        )}
      >
        {PARTSTAT_LABEL[guest.partstat] ?? guest.partstat}
      </span>
    </li>
  );
}

/**
 * Rich, interactive rendering of a calendar invitation carried by an email attachment (Google/Outlook
 * `.ics` or a `text/calendar` part) — the in-mail equivalent of the Zoho/Google invite card. Shows the
 * event, guests and meeting link, and lets the reader RSVP (Yes / Maybe / No); the response is stored
 * on their calendar and emailed back to the organizer. Past events are shown read-only.
 */
export function EventInviteCard({
  messageId,
  invite,
  onRespond,
}: {
  messageId: string;
  invite: CalendarInviteVM;
  /**
   * Override how an RSVP is submitted. Mail leaves this undefined and uses the mailbox invite action;
   * chat passes a conversation-scoped action so the response is stored + notified for THAT message.
   */
  onRespond?: (response: InviteResponse) => Promise<{ ok: boolean; message?: string }>;
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [response, setResponse] = useState<string | undefined>(invite.yourResponse);
  const [error, setError] = useState<string | null>(null);

  const isCancel = invite.method === 'CANCEL';
  const readOnly = invite.expired || isCancel;

  const choose = (value: InviteResponse, partstat: string) => {
    if (readOnly || pending) return;
    setError(null);
    const previous = response;
    setResponse(partstat); // optimistic
    startTransition(async () => {
      const result = onRespond
        ? await onRespond(value)
        : await respondToInvite(messageId, invite.attachmentId, value);
      if (!result.ok) {
        setResponse(previous);
        setError(result.message ?? 'Could not save your response.');
        return;
      }
      router.refresh();
    });
  };

  const organizerLabel = invite.organizer?.name || invite.organizer?.email;

  return (
    <section
      aria-label={`Calendar invitation: ${invite.title}`}
      className="mt-5 overflow-hidden rounded-2xl border border-border bg-card shadow-soft"
    >
      {(invite.expired || isCancel) && (
        <p className="bg-secondary px-4 py-1.5 text-center text-xs font-medium text-muted-foreground">
          {isCancel ? 'This event was cancelled' : 'This event has ended'}
        </p>
      )}

      <div className="space-y-4 p-4">
        <div className="flex items-start gap-3">
          <span className="mt-0.5 grid size-9 shrink-0 place-items-center rounded-xl bg-highlight/40 text-highlight-foreground">
            <CalendarClock className="size-4" aria-hidden="true" />
          </span>
          <div className="min-w-0 flex-1">
            <p className="text-base font-semibold leading-tight">{invite.title}</p>
            {organizerLabel && (
              <p className="mt-0.5 text-xs text-muted-foreground">{organizerLabel} invites you</p>
            )}
            <p className="mt-1 text-sm text-muted-foreground" suppressHydrationWarning>
              {formatWhen(invite)}
            </p>
          </div>
        </div>

        {(invite.meetingLink || invite.location) && (
          <div className="flex flex-wrap items-center gap-3">
            {invite.meetingLink && (
              <a
                href={invite.meetingLink}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 rounded-lg bg-primary px-3 py-1.5 text-xs font-semibold text-primary-foreground transition-colors hover:bg-primary/90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <Video className="size-3.5" aria-hidden="true" />
                Join meeting
              </a>
            )}
            {invite.location && invite.location !== invite.meetingLink && (
              <span className="inline-flex min-w-0 items-center gap-1.5 text-xs text-muted-foreground">
                <MapPin className="size-3.5 shrink-0" aria-hidden="true" />
                <span className="truncate">{invite.location}</span>
              </span>
            )}
          </div>
        )}

        {invite.guests.length > 0 && (
          <div>
            <p className="mb-1.5 flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
              <Users className="size-3.5" aria-hidden="true" />
              {invite.guests.length} {invite.guests.length === 1 ? 'guest' : 'guests'}
            </p>
            <ul className="space-y-1.5">
              {invite.guests.map((g) => (
                <GuestRow key={g.email} guest={g} />
              ))}
            </ul>
          </div>
        )}

        {invite.notes && (
          <p className="whitespace-pre-wrap border-t border-border pt-3 text-xs text-muted-foreground">
            {invite.notes}
          </p>
        )}

        {!readOnly && (
          <div className="border-t border-border pt-3">
            <p className="mb-2 text-xs font-medium text-foreground">Going?</p>
            <div className="flex gap-2">
              {RSVP_OPTIONS.map(({ value, partstat, label, Icon }) => {
                const active = response === partstat;
                return (
                  <button
                    key={value}
                    type="button"
                    disabled={pending}
                    aria-pressed={active}
                    onClick={() => choose(value, partstat)}
                    className={cn(
                      'inline-flex flex-1 items-center justify-center gap-1.5 rounded-lg border px-3 py-1.5 text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-60',
                      active
                        ? 'border-primary bg-primary text-primary-foreground'
                        : 'border-border text-foreground hover:bg-accent',
                    )}
                  >
                    <Icon className="size-3.5" aria-hidden="true" />
                    {label}
                  </button>
                );
              })}
            </div>
            {error && <p className="mt-2 text-xs text-destructive">{error}</p>}
          </div>
        )}

        {readOnly && response && (
          <p className="border-t border-border pt-3 text-xs text-muted-foreground">
            You responded:{' '}
            <span className="font-medium">{PARTSTAT_LABEL[response] ?? response}</span>
          </p>
        )}
      </div>
    </section>
  );
}
