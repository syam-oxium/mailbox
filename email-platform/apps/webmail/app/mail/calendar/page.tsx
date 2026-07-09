import { Badge } from '@email-platform/ui';
import { CalendarClock, MapPin, Repeat, Users } from 'lucide-react';
import { platform, ensureSeeded } from '@app/lib/platform';
import { PageShell } from '@app/components/page-shell';
import { TIME_LOCALE } from '@app/lib/ui-helpers';

export const dynamic = 'force-dynamic';

function formatDay(d: Date): string {
  return d.toLocaleDateString(TIME_LOCALE, { weekday: 'long', month: 'long', day: 'numeric' });
}

function formatTime(d: Date): string {
  return d.toLocaleTimeString(TIME_LOCALE, { hour: 'numeric', minute: '2-digit', hour12: true });
}

export default async function CalendarPage() {
  await ensureSeeded();
  const from = new Date();
  from.setHours(0, 0, 0, 0);
  const to = new Date(from);
  to.setDate(to.getDate() + 14);

  const occurrences = await platform.calendar.occurrencesInRange(platform.calendarId, from, to);

  const byDay = new Map<string, typeof occurrences>();
  for (const occ of occurrences) {
    const key = occ.start.toDateString();
    const list = byDay.get(key) ?? [];
    list.push(occ);
    byDay.set(key, list);
  }

  return (
    <PageShell
      title="Calendar"
      description="Your next two weeks, expanded from recurring and one-off events."
    >
      {byDay.size === 0 ? (
        <p className="rounded-2xl border border-dashed border-border bg-card/50 p-10 text-center text-muted-foreground">
          No upcoming events.
        </p>
      ) : (
        <ol className="space-y-8">
          {[...byDay.entries()].map(([day, items]) => {
            const date = new Date(day);
            return (
              <li key={day} className="grid gap-4 sm:grid-cols-[7rem_1fr]">
                <div className="sm:sticky sm:top-2 sm:self-start">
                  <p className="text-sm font-semibold">{formatDay(date)}</p>
                  <p className="text-xs text-muted-foreground">
                    {items.length} {items.length === 1 ? 'event' : 'events'}
                  </p>
                </div>
                <ul className="space-y-3">
                  {items.map((occ, i) => (
                    <li
                      key={`${occ.event.id}-${i}`}
                      className="flex items-start gap-3 rounded-2xl border border-border bg-card p-4 shadow-soft transition-shadow hover:shadow-card"
                    >
                      <span className="mt-0.5 flex size-9 shrink-0 items-center justify-center rounded-xl bg-highlight/40 text-highlight-foreground">
                        <CalendarClock className="size-4" aria-hidden="true" />
                      </span>
                      <div className="min-w-0 flex-1">
                        <p className="font-semibold">{occ.event.summary}</p>
                        <p className="mt-0.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-muted-foreground">
                          <span>
                            {formatTime(occ.start)} – {formatTime(occ.end)}
                          </span>
                          {occ.event.location && (
                            <span className="flex items-center gap-1">
                              <MapPin className="size-3.5" aria-hidden="true" />
                              {occ.event.location}
                            </span>
                          )}
                        </p>
                        <div className="mt-2 flex flex-wrap items-center gap-2">
                          {occ.event.rrule && (
                            <Badge variant="secondary" className="gap-1">
                              <Repeat className="size-3" aria-hidden="true" />
                              Recurring
                            </Badge>
                          )}
                          {occ.event.attendees.length > 0 && (
                            <Badge variant="outline" className="gap-1">
                              <Users className="size-3" aria-hidden="true" />
                              {occ.event.attendees.length} guest
                              {occ.event.attendees.length === 1 ? '' : 's'}
                            </Badge>
                          )}
                        </div>
                      </div>
                    </li>
                  ))}
                </ul>
              </li>
            );
          })}
        </ol>
      )}
    </PageShell>
  );
}
