import { MessageRowsSkeleton, Skeleton } from '@app/components/skeletons';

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
        <Skeleton className="size-2.5 shrink-0 rounded-full" />
        <div className="min-w-0 flex-1 space-y-1.5">
          <Skeleton className="h-3.5 w-44" />
          <Skeleton className="h-2.5 w-64 max-w-full" />
        </div>
        <Skeleton className="h-8 w-24 rounded-md" />
      </header>
      <div className="flex min-h-0 flex-1">
        <div className="min-h-0 w-full shrink-0 border-r border-border md:w-[380px]">
          <MessageRowsSkeleton rows={8} />
        </div>
        <div className="hidden flex-1 md:block" />
      </div>
    </div>
  );
}
