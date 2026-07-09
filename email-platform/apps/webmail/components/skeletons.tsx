import { cn } from '@email-platform/ui';

/**
 * Shared skeleton primitives for route `loading.tsx` files. Next shows these the instant a
 * navigation starts, so every click gets immediate visual feedback while the server renders —
 * pages must never appear to "hang" on slow data (external IMAP, cold caches, first compiles).
 * Pure presentational server components; `bg-muted` keeps them correct in light and dark themes.
 */

export function Skeleton({ className }: { className?: string }) {
  return <div className={cn('animate-pulse rounded bg-muted', className)} aria-hidden="true" />;
}

/** Avatar + two-line rows, the shape of every message/conversation list in the app. */
export function MessageRowsSkeleton({ rows = 8 }: { rows?: number }) {
  return (
    <>
      {Array.from({ length: rows }, (_, i) => (
        <div key={i} className="flex gap-3 border-b border-border px-4 py-3">
          <Skeleton className="mt-0.5 size-8 shrink-0 rounded-full" />
          <div className="min-w-0 flex-1 space-y-1.5">
            <div className="flex items-baseline justify-between gap-2">
              <Skeleton className="h-3 w-32" />
              <Skeleton className="h-2.5 w-10" />
            </div>
            <Skeleton className="h-3 w-52 max-w-full" />
          </div>
        </div>
      ))}
    </>
  );
}

/** PageShell-shaped module page: serif title row, description, then stacked content cards. */
export function ModulePageSkeleton({ cards = 3 }: { cards?: number }) {
  return (
    <div
      className="h-full overflow-hidden bg-background"
      aria-busy="true"
      aria-label="Loading page"
    >
      <div className="mx-auto w-full max-w-5xl px-4 py-6 md:px-8">
        <header className="mb-5 space-y-2">
          <Skeleton className="h-7 w-48" />
          <Skeleton className="h-3.5 w-80 max-w-full" />
        </header>
        <div className="space-y-5">
          {Array.from({ length: cards }, (_, i) => (
            <div key={i} className="space-y-3 rounded-xl border border-border bg-card p-6">
              <Skeleton className="h-4 w-40" />
              <Skeleton className="h-3 w-72 max-w-full" />
              <Skeleton className="h-24 w-full" />
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
