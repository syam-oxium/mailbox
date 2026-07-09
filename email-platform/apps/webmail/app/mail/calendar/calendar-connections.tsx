'use client';

import { useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { Checkbox, cn } from '@email-platform/ui';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@email-platform/ui/dropdown-menu';
import { AlertCircle, Plus, X } from 'lucide-react';
import type { CalendarConnectionVM, ProviderStatusVM } from './calendar-types';
import { removeCalendarConnection } from '@app/lib/calendar-connection-actions';

/** Colour token → dot background. Matches the set cycled by the service (CONNECTION_COLORS). */
const COLOR_DOT: Record<string, string> = {
  primary: 'bg-primary',
  highlight: 'bg-highlight',
  success: 'bg-success',
  warning: 'bg-warning',
  destructive: 'bg-destructive',
};

interface CalendarConnectionsProps {
  connections: CalendarConnectionVM[];
  providers: ProviderStatusVM[];
  /** Overlay calendar ids currently visible on the grid (`ext:<connectionId>`). */
  visibleIds: string[];
  onToggle: (calendarId: string) => void;
}

/**
 * Left-rail section for external calendars (SYS-CAL-009): an "Add calendar" menu that starts the
 * Google/Outlook OAuth connect flow (a full-page navigation to the connect route), and the list of
 * already-connected accounts with a visibility toggle and a disconnect control. Providers without
 * configured credentials appear disabled with a hint rather than as dead buttons.
 */
export function CalendarConnections({
  connections,
  providers,
  visibleIds,
  onToggle,
}: CalendarConnectionsProps) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();

  const disconnect = (connectionId: string) => {
    startTransition(async () => {
      await removeCalendarConnection(connectionId);
      router.refresh();
    });
  };

  return (
    <div>
      <div className="mb-2 flex items-center justify-between">
        <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
          Other calendars
        </p>
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <button
              type="button"
              aria-label="Add calendar"
              className="flex size-6 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-accent hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <Plus className="size-4" aria-hidden="true" />
            </button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="w-56">
            <DropdownMenuLabel>Connect a calendar</DropdownMenuLabel>
            <DropdownMenuSeparator />
            {providers.map((p) =>
              p.configured ? (
                <DropdownMenuItem key={p.provider} asChild>
                  <a href={`/api/calendar/connect/${p.provider}`}>Connect {p.label}</a>
                </DropdownMenuItem>
              ) : (
                <DropdownMenuItem
                  key={p.provider}
                  disabled
                  className="flex-col items-start gap-0.5"
                >
                  <span>{p.label}</span>
                  <span className="text-[10px] text-muted-foreground">Set up credentials</span>
                </DropdownMenuItem>
              ),
            )}
          </DropdownMenuContent>
        </DropdownMenu>
      </div>

      {connections.length === 0 ? (
        <p className="px-1.5 text-xs text-muted-foreground">
          Connect Google or Outlook to see those events here.
        </p>
      ) : (
        <ul className="space-y-1">
          {connections.map((conn) => {
            const checked = visibleIds.includes(conn.calendarId);
            return (
              <li
                key={conn.connectionId}
                className="group flex items-center gap-2 rounded-md px-1.5 py-1 transition-colors hover:bg-accent"
              >
                <Checkbox
                  checked={checked}
                  onCheckedChange={() => onToggle(conn.calendarId)}
                  aria-label={`Toggle ${conn.displayName}`}
                />
                <span
                  className={cn(
                    'size-2.5 shrink-0 rounded-full',
                    COLOR_DOT[conn.color] ?? 'bg-primary',
                  )}
                  aria-hidden="true"
                />
                <span className="min-w-0 flex-1 truncate text-sm" title={conn.displayName}>
                  {conn.displayName}
                </span>
                {conn.status === 'error' && (
                  <AlertCircle
                    className="size-3.5 shrink-0 text-destructive"
                    aria-label={`Sync error: ${conn.error ?? 'reconnect needed'}`}
                  />
                )}
                <button
                  type="button"
                  disabled={pending}
                  onClick={() => disconnect(conn.connectionId)}
                  aria-label={`Disconnect ${conn.displayName}`}
                  className="flex size-5 items-center justify-center rounded text-muted-foreground opacity-0 transition-opacity hover:text-destructive focus-visible:opacity-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring group-hover:opacity-100 disabled:opacity-50"
                >
                  <X className="size-3.5" aria-hidden="true" />
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
