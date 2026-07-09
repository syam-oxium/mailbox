import { MessageRowsSkeleton, Skeleton } from '@app/components/skeletons';

/** Instant skeleton for the mailbox folder view (conversation list) while the server renders. */
export default function FolderLoading() {
  return (
    <div className="flex h-full min-h-0" aria-busy="true" aria-label="Loading mailbox">
      <section className="flex h-full min-h-0 w-full flex-1 flex-col bg-background">
        <div className="flex items-center justify-between border-b border-border px-4 py-3">
          <Skeleton className="h-4 w-24" />
          <div className="flex gap-2">
            <Skeleton className="size-7 rounded-md" />
            <Skeleton className="size-7 rounded-md" />
          </div>
        </div>
        <div className="min-h-0 flex-1 overflow-hidden">
          <MessageRowsSkeleton rows={10} />
        </div>
      </section>
    </div>
  );
}
