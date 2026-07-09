'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { cn } from '@email-platform/ui';
import { AlertCircle, Plus } from 'lucide-react';
import type { ExternalAccountVM } from '@app/lib/external-mail-types';

/** Colour token → dot background. Matches the set cycled by the service (ACCOUNT_COLORS). */
const COLOR_DOT: Record<string, string> = {
  highlight: 'bg-highlight',
  success: 'bg-success',
  warning: 'bg-warning',
  destructive: 'bg-destructive',
};

/**
 * Sidebar section for linked external email accounts (SYS-EXT-001): one entry per account linking
 * to its live IMAP inbox, plus a "+" shortcut to the settings card where accounts are added. Hidden
 * entirely until the first account exists — the settings card is the discovery point.
 */
export function ExternalAccountsNav({
  accounts,
  onNavigate,
}: {
  accounts: ExternalAccountVM[];
  onNavigate?: () => void;
}) {
  const pathname = usePathname();
  if (accounts.length === 0) return null;

  return (
    <div>
      <div className="flex items-center justify-between px-2 pb-1">
        <p className="text-xs font-medium text-muted-foreground">Other accounts</p>
        <Link
          href="/mail/settings"
          onClick={onNavigate}
          aria-label="Add email account"
          className="flex size-5 items-center justify-center rounded text-muted-foreground transition-colors hover:bg-accent hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          <Plus className="size-3.5" aria-hidden="true" />
        </Link>
      </div>
      <ul className="space-y-0.5">
        {accounts.map((a) => {
          const href = `/mail/accounts/${a.id}`;
          const active = decodeURIComponent(pathname).startsWith(href);
          return (
            <li key={a.id}>
              <Link
                href={href}
                onClick={onNavigate}
                aria-current={active ? 'page' : undefined}
                className={cn(
                  'flex min-h-[30px] items-center gap-2.5 rounded-md px-2 py-1 text-[13px] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                  active
                    ? 'bg-sidebar-accent font-medium text-sidebar-accent-foreground'
                    : 'text-sidebar-foreground hover:bg-accent hover:text-accent-foreground',
                )}
              >
                <span
                  className={cn(
                    'ml-0.5 size-2.5 shrink-0 rounded-full',
                    COLOR_DOT[a.color] ?? 'bg-primary',
                  )}
                  aria-hidden="true"
                />
                <span className="flex-1 truncate" title={a.accountEmail}>
                  {a.displayName}
                </span>
                {a.status === 'error' && (
                  <AlertCircle
                    className="size-3.5 shrink-0 text-destructive"
                    aria-label={`Connection error: ${a.error ?? 'check settings'}`}
                  />
                )}
              </Link>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
