import { Skeleton } from '@app/components/skeletons';

/** Instant skeleton for a conversation view while the thread loads. */
export default function ThreadLoading() {
  return (
    <div
      className="h-full overflow-hidden bg-background"
      aria-busy="true"
      aria-label="Loading conversation"
    >
      <div className="mx-auto w-full max-w-3xl space-y-5 px-4 py-6 md:px-8">
        <Skeleton className="h-6 w-2/3" />
        <div className="flex items-center gap-3">
          <Skeleton className="size-9 rounded-full" />
          <div className="space-y-1.5">
            <Skeleton className="h-3 w-40" />
            <Skeleton className="h-2.5 w-56" />
          </div>
        </div>
        <div className="space-y-2.5 rounded-xl border border-border bg-card p-5">
          <Skeleton className="h-3 w-full" />
          <Skeleton className="h-3 w-11/12" />
          <Skeleton className="h-3 w-4/5" />
          <Skeleton className="h-3 w-2/3" />
        </div>
      </div>
    </div>
  );
}
