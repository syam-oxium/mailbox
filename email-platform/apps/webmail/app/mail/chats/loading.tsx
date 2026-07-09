import { MessageRowsSkeleton, Skeleton } from '@app/components/skeletons';

/** Instant skeleton for chats: conversation list on the left, thread pane on the right. */
export default function ChatsLoading() {
  return (
    <div className="flex h-full min-h-0" aria-busy="true" aria-label="Loading chats">
      <div className="flex h-full w-full flex-col border-r border-border md:w-[320px] md:shrink-0">
        <div className="border-b border-border px-4 py-3">
          <Skeleton className="h-4 w-24" />
        </div>
        <div className="min-h-0 flex-1 overflow-hidden">
          <MessageRowsSkeleton rows={9} />
        </div>
      </div>
      <div className="hidden min-h-0 flex-1 flex-col md:flex">
        <div className="flex items-center gap-3 border-b border-border px-4 py-3">
          <Skeleton className="size-8 rounded-full" />
          <Skeleton className="h-4 w-40" />
        </div>
        <div className="flex-1 space-y-4 p-6">
          <Skeleton className="h-10 w-2/3 rounded-2xl" />
          <Skeleton className="ml-auto h-10 w-1/2 rounded-2xl" />
          <Skeleton className="h-10 w-3/5 rounded-2xl" />
        </div>
        <div className="border-t border-border p-3">
          <Skeleton className="h-10 w-full rounded-xl" />
        </div>
      </div>
    </div>
  );
}
