export interface ActivityEvent {
  id: string;
  actor: string;
  action: string;
  at: string | number | Date;
}

/**
 * Accessible activity / audit timeline (Doc-2 UI-COLLAB-005): an ordered list of who did what and
 * when, with machine-readable timestamps, so hand-offs and accountability are legible to everyone.
 */
export function ActivityTimeline({ events }: { events: ActivityEvent[] }) {
  if (events.length === 0) {
    return <p className="text-sm text-muted-foreground">No activity yet.</p>;
  }
  return (
    <ol aria-label="Activity timeline" className="space-y-2">
      {events.map((e) => {
        const date = new Date(e.at);
        return (
          <li key={e.id} className="flex items-baseline gap-2 text-sm">
            <span className="font-medium">{e.actor}</span>
            <span className="text-muted-foreground">{e.action}</span>
            <time dateTime={date.toISOString()} className="ml-auto text-xs text-muted-foreground">
              {safeRelative(date)}
            </time>
          </li>
        );
      })}
    </ol>
  );
}

function safeRelative(date: Date, now: number = Date.now()): string {
  const secs = Math.round((now - date.getTime()) / 1000);
  if (!Number.isFinite(secs)) return date.toISOString();
  const units: [number, string][] = [
    [60, 'second'],
    [60, 'minute'],
    [24, 'hour'],
    [7, 'day'],
    [4.34, 'week'],
    [12, 'month'],
    [Number.POSITIVE_INFINITY, 'year'],
  ];
  let value = Math.abs(secs);
  let unit = 'second';
  for (const [factor, name] of units) {
    unit = name;
    if (value < factor) break;
    value = Math.floor(value / factor);
  }
  return `${value} ${unit}${value === 1 ? '' : 's'} ago`;
}
