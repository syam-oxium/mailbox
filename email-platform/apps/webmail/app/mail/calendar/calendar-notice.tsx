'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { cn } from '@email-platform/ui';
import { AlertCircle, CheckCircle2, X } from 'lucide-react';
import type { CalendarNoticeVM } from './calendar-types';

/**
 * Transient banner shown after the OAuth connect flow returns to the calendar (via the
 * `?calendarConnected=` / `?calendarError=` params the connect routes append). Dismissing it strips
 * the params with a shallow `replace` so a refresh doesn't resurrect the message.
 */
export function CalendarNotice({ notice }: { notice: CalendarNoticeVM }) {
  const router = useRouter();
  const [open, setOpen] = useState(true);
  if (!open) return null;

  const dismiss = () => {
    setOpen(false);
    router.replace('/mail/calendar');
  };

  const Icon = notice.kind === 'success' ? CheckCircle2 : AlertCircle;

  return (
    <div className="pointer-events-none absolute inset-x-0 top-3 z-20 flex justify-center px-4">
      <div
        role="status"
        className={cn(
          'pointer-events-auto flex items-center gap-2 rounded-lg border px-3 py-2 text-sm shadow-card',
          notice.kind === 'success'
            ? 'border-success/30 bg-success/10 text-success'
            : 'border-destructive/30 bg-destructive/10 text-destructive',
        )}
      >
        <Icon className="size-4 shrink-0" aria-hidden="true" />
        <span>{notice.text}</span>
        <button
          type="button"
          onClick={dismiss}
          aria-label="Dismiss"
          className="ml-1 flex size-5 items-center justify-center rounded transition-colors hover:bg-foreground/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          <X className="size-3.5" aria-hidden="true" />
        </button>
      </div>
    </div>
  );
}
