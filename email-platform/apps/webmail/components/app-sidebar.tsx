'use client';

import Link from 'next/link';
import { Avatar, AvatarFallback } from '@email-platform/ui';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@email-platform/ui/dropdown-menu';
import { Settings, ChevronDown, LogOut, PenSquare, Search } from 'lucide-react';
import { logout } from '@app/lib/actions';
import { MailNav } from '@app/components/mail-nav';
import { ExternalAccountsNav } from '@app/components/external-accounts-nav';
import type { WebmailIdentity } from '@app/lib/identity';
import type { ExternalAccountVM } from '@app/lib/external-mail-types';

/**
 * Notion-Mail-style folder sidebar (Mail-only): account + compose at top, a search row, and the
 * Views/Mail folder groups. Workspace modules and footer links now live in the far-left AppRail.
 * Shared by the desktop shell and the mobile drawer.
 */
export function AppSidebar({
  folders,
  owner,
  identity,
  externalAccounts = [],
  onCompose,
  onNavigate,
  onOpenSearch,
}: {
  folders: { name: string; unread: number }[];
  owner: string;
  /** Signed-in user's resolved profile (real name, designation, org). */
  identity: WebmailIdentity;
  /** Linked external email accounts, shown as an "Other accounts" group (SYS-EXT-001). */
  externalAccounts?: ExternalAccountVM[];
  onCompose?: () => void;
  onNavigate?: () => void;
  onOpenSearch?: () => void;
}) {
  // `name` is already resolved server-side (real display name or the email's local-part). The
  // secondary line is designation and/or org, e.g. "Head of Sales · Oxium" — shown only when set.
  const displayName = identity.name;
  const avatarInitial = (displayName || owner).slice(0, 1).toUpperCase();
  const subtitle = [identity.designation, identity.orgName].filter(Boolean).join(' · ');

  return (
    <div className="flex h-full flex-col gap-0.5 p-2 text-sm">
      {/* Account + compose (brand mark now lives top-right in the app top bar). */}
      <div className="flex items-center gap-1">
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <button
              type="button"
              className="flex min-w-0 flex-1 items-center gap-2 rounded-md px-2 py-1.5 text-left transition-colors hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <Avatar className="size-6">
                <AvatarFallback className="bg-chart-4/80 text-[10px] font-semibold text-foreground">
                  {avatarInitial}
                </AvatarFallback>
              </Avatar>
              <span className="flex min-w-0 flex-1 flex-col">
                <span className="truncate text-[13px] font-semibold leading-tight">
                  {displayName}
                </span>
                {subtitle && (
                  <span className="truncate text-[11px] leading-tight text-muted-foreground">
                    {subtitle}
                  </span>
                )}
              </span>
              <ChevronDown className="size-3.5 shrink-0 text-muted-foreground" aria-hidden="true" />
            </button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="start" className="w-56">
            <DropdownMenuLabel className="font-normal">
              <span className="block text-sm font-semibold">{displayName}</span>
              {subtitle && (
                <span className="block truncate text-xs text-muted-foreground">{subtitle}</span>
              )}
              <span className="block truncate text-xs text-muted-foreground">{owner}</span>
            </DropdownMenuLabel>
            <DropdownMenuSeparator />
            <DropdownMenuItem asChild>
              <Link href="/mail/settings" onClick={onNavigate} className="gap-2">
                <Settings className="size-4" aria-hidden="true" />
                Settings
              </Link>
            </DropdownMenuItem>
            <DropdownMenuSeparator />
            <DropdownMenuItem
              onSelect={(e) => {
                e.preventDefault();
                void logout();
              }}
              className="gap-2 text-destructive focus:text-destructive"
            >
              <LogOut className="size-4" aria-hidden="true" />
              Sign out
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
        <button
          type="button"
          aria-label="Compose"
          onClick={onCompose}
          className="flex size-8 shrink-0 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-accent hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          <PenSquare className="size-4" aria-hidden="true" />
        </button>
      </div>

      {/* Search — opens the command palette (⌘K) */}
      <button
        type="button"
        onClick={onOpenSearch}
        className="relative mb-1 flex h-8 w-full items-center gap-2 rounded-md border border-transparent bg-secondary/70 pl-8 pr-2 text-[13px] text-muted-foreground transition-colors hover:bg-secondary focus-visible:border-ring focus-visible:bg-card focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
      >
        <Search
          className="pointer-events-none absolute left-2.5 top-1/2 size-4 -translate-y-1/2 text-muted-foreground"
          aria-hidden="true"
        />
        <span className="flex-1 text-left">Search</span>
        <kbd className="pointer-events-none hidden rounded border border-border bg-card px-1.5 text-[10px] font-medium text-muted-foreground sm:inline-block">
          ⌘K
        </kbd>
      </button>

      {/* Views + Mail + linked external accounts */}
      <div className="-mx-1 flex min-h-0 flex-1 flex-col gap-3 overflow-auto px-1 py-1 scrollbar-soft">
        <MailNav folders={folders} onNavigate={onNavigate} />
        <ExternalAccountsNav accounts={externalAccounts} onNavigate={onNavigate} />
      </div>
    </div>
  );
}
