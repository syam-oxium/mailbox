'use client';

import { useRouter, usePathname, useSearchParams } from 'next/navigation';
import { cn } from '@email-platform/ui';

const FILTERS = [
  { key: '', label: 'All' },
  { key: 'unread', label: 'Unread' },
  { key: 'starred', label: 'Starred' },
] as const;

/** Quick filter pills for the conversation list (Doc-2 UI-QUEUE); folder-scoped, deep-linkable. */
export function ListFilters({ current }: { current: string }) {
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();

  function choose(key: string) {
    const sp = new URLSearchParams(params.toString());
    if (key) sp.set('filter', key);
    else sp.delete('filter');
    sp.delete('thread');
    const qs = sp.toString();
    router.push(qs ? `${pathname}?${qs}` : pathname);
  }

  return (
    <div role="group" aria-label="Filter conversations" className="flex items-center gap-1">
      {FILTERS.map((f) => {
        const active = current === f.key;
        return (
          <button
            key={f.key || 'all'}
            type="button"
            aria-pressed={active}
            onClick={() => choose(f.key)}
            className={cn(
              'rounded-full px-2.5 py-1 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
              active
                ? 'bg-secondary text-foreground'
                : 'text-muted-foreground hover:bg-accent hover:text-foreground',
            )}
          >
            {f.label}
          </button>
        );
      })}
    </div>
  );
}
