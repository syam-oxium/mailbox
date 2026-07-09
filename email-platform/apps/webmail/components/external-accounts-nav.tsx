'use client';

import Link from 'next/link';
import { usePathname, useSearchParams } from 'next/navigation';
import { cn } from '@email-platform/ui';
import {
  AlertCircle,
  Archive,
  Clock,
  FileText,
  Inbox,
  Plus,
  Send,
  ShieldAlert,
  Star,
  Trash2,
} from 'lucide-react';
import {
  EXTERNAL_FOLDER_NAV,
  type ExternalAccountVM,
  type ExternalFolderKey,
} from '@app/lib/external-mail-types';

/** Colour token → dot background. Matches the set cycled by the service (ACCOUNT_COLORS). */
const COLOR_DOT: Record<string, string> = {
  highlight: 'bg-highlight',
  success: 'bg-success',
  warning: 'bg-warning',
  destructive: 'bg-destructive',
};

/** Same icon language as the primary MailNav, so the sections read as "the same mailbox concepts". */
const FOLDER_ICONS: Record<ExternalFolderKey, typeof Inbox> = {
  inbox: Inbox,
  starred: Star,
  sent: Send,
  drafts: FileText,
  spam: ShieldAlert,
  trash: Trash2,
  archive: Archive,
};

const FOLDER_ICON_COLOR: Partial<Record<ExternalFolderKey, string>> = {
  inbox: 'text-destructive',
  starred: 'text-warning',
};

/**
 * Sidebar section for linked external email accounts (SYS-EXT-001): one entry per account, and —
 * for the account currently open — the standard mail sections (Inbox, Starred, Sent, …) exactly
 * like the primary mailbox nav, each linking to `/mail/accounts/<id>?f=<section>`. A "+" shortcut
 * opens the settings card where accounts are added. Hidden entirely until the first account exists.
 */
export function ExternalAccountsNav({
  accounts,
  onNavigate,
}: {
  accounts: ExternalAccountVM[];
  onNavigate?: () => void;
}) {
  const pathname = usePathname();
  const searchParams = useSearchParams();
  if (accounts.length === 0) return null;

  const activeFolder = (searchParams.get('f') as ExternalFolderKey | null) ?? 'inbox';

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
          const accountOpen = decodeURIComponent(pathname).startsWith(href);
          return (
            <li key={a.id}>
              <Link
                href={href}
                onClick={onNavigate}
                aria-current={accountOpen ? 'page' : undefined}
                className={cn(
                  'flex min-h-[30px] items-center gap-2.5 rounded-md px-2 py-1 text-[13px] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                  accountOpen && !searchParams.get('f')
                    ? 'font-medium text-sidebar-accent-foreground'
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

              {/* The standard sections, shown for the account that's open — like the primary nav. */}
              {accountOpen && (
                <ul className="mt-0.5 space-y-0.5 border-l border-border pl-3 ml-3.5">
                  {EXTERNAL_FOLDER_NAV.map(({ key, label }) => {
                    const Icon = FOLDER_ICONS[key] ?? Clock;
                    const active = activeFolder === key;
                    return (
                      <li key={key}>
                        <Link
                          href={key === 'inbox' ? href : `${href}?f=${key}`}
                          onClick={onNavigate}
                          aria-current={active ? 'page' : undefined}
                          className={cn(
                            'flex min-h-[28px] items-center gap-2.5 rounded-md px-2 py-0.5 text-[13px] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                            active
                              ? 'bg-sidebar-accent font-medium text-sidebar-accent-foreground'
                              : 'text-sidebar-foreground hover:bg-accent hover:text-accent-foreground',
                          )}
                        >
                          <Icon
                            className={cn(
                              'size-[16px] shrink-0',
                              FOLDER_ICON_COLOR[key] ?? 'text-muted-foreground',
                            )}
                            aria-hidden="true"
                          />
                          <span className="flex-1 truncate">{label}</span>
                        </Link>
                      </li>
                    );
                  })}
                </ul>
              )}
            </li>
          );
        })}
      </ul>
    </div>
  );
}
