import { Skeleton } from '@app/components/skeletons';

/** Instant skeleton for the calendar: toolbar plus a week grid, so the shape reads immediately. */
export default function CalendarLoading() {
  return (
    <div
      className="flex h-full min-h-0 flex-col bg-background"
      aria-busy="true"
      aria-label="Loading calendar"
    >
      <div className="flex items-center justify-between border-b border-border px-4 py-3">
        <Skeleton className="h-5 w-40" />
        <div className="flex gap-2">
          <Skeleton className="h-8 w-20 rounded-md" />
          <Skeleton className="h-8 w-28 rounded-md" />
        </div>
      </div>
      <div className="grid min-h-0 flex-1 grid-cols-7 gap-px overflow-hidden bg-border p-px">
        {Array.from({ length: 7 }, (_, day) => (
          <div key={day} className="space-y-2 bg-background p-2">
            <Skeleton className="mx-auto h-3 w-10" />
            {Array.from({ length: 2 + (day % 3) }, (_, i) => (
              <Skeleton key={i} className="h-10 w-full rounded-md" />
            ))}
          </div>
        ))}
      </div>
    </div>
  );
}
