/**
 * Instant skeleton for an external-account folder view. Shown by Next the moment a navigation
 * targets this segment, so clicking an account/section responds immediately even while the live
 * IMAP fetch is still in flight (only cold-cache loads take noticeable time — see the service's
 * read cache).
 */
export default function ExternalAccountLoading() {
  return (
    <div className="flex h-full min-h-0 flex-col" aria-busy="true" aria-label="Loading mailbox">
      <header className="flex items-center gap-3 border-b border-border px-4 py-3">
        <span className="size-2.5 shrink-0 animate-pulse rounded-full bg-muted" />
        <div className="min-w-0 flex-1 space-y-1.5">
          <div className="h-3.5 w-44 animate-pulse rounded bg-muted" />
          <div className="h-2.5 w-64 animate-pulse rounded bg-muted" />
        </div>
        <div className="h-8 w-24 animate-pulse rounded-md bg-muted" />
      </header>
      <div className="flex min-h-0 flex-1">
        <div className="min-h-0 w-full shrink-0 border-r border-border md:w-[380px]">
          {Array.from({ length: 8 }, (_, i) => (
            <div key={i} className="flex gap-3 border-b border-border px-4 py-3">
              <div className="mt-0.5 size-8 shrink-0 animate-pulse rounded-full bg-muted" />
              <div className="min-w-0 flex-1 space-y-1.5">
                <div className="flex items-baseline justify-between gap-2">
                  <div className="h-3 w-32 animate-pulse rounded bg-muted" />
                  <div className="h-2.5 w-10 animate-pulse rounded bg-muted" />
                </div>
                <div className="h-3 w-52 animate-pulse rounded bg-muted" />
              </div>
            </div>
          ))}
        </div>
        <div className="hidden flex-1 md:block" />
      </div>
    </div>
  );
}
