'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { Avatar, AvatarFallback, cn, Logo } from '@email-platform/ui';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@email-platform/ui/dropdown-menu';
import {
  Users,
  CalendarDays,
  Contact,
  Settings,
  ChevronDown,
  LogOut,
  PenSquare,
  Search,
  LifeBuoy,
  Download,
} from 'lucide-react';
import { logout } from '@app/lib/actions';
import { MailNav } from '@app/components/mail-nav';

const MODULES = [
  { href: '/mail/shared', label: 'Team inbox', icon: Users },
  { href: '/mail/calendar', label: 'Calendar', icon: CalendarDays },
  { href: '/mail/contacts', label: 'Contacts', icon: Contact },
] as const;

/**
 * Notion-Mail-style left rail: account + compose at top, a search row, the Views/Mail groups,
 * workspace modules, and a quiet footer. Shared by the desktop rail and the mobile drawer.
 */
export function AppSidebar({
  folders,
  owner,
  onCompose,
  onNavigate,
  onOpenSearch,
}: {
  folders: { name: string; unread: number }[];
  owner: string;
  onCompose?: () => void;
  onNavigate?: () => void;
  onOpenSearch?: () => void;
}) {
  const pathname = usePathname();

  const footItem =
    'flex items-center gap-2.5 rounded-md px-2 py-1.5 text-[13px] text-sidebar-foreground transition-colors hover:bg-accent hover:text-accent-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring';

  return (
    <div className="flex h-full flex-col gap-0.5 p-2 text-sm">
      {/* Brand */}
      <div className="flex items-center px-2 pb-1 pt-1">
        <Logo className="h-4 w-auto text-foreground" />
      </div>
      {/* Account + compose */}
      <div className="flex items-center gap-1">
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <button
              type="button"
              className="flex min-w-0 flex-1 items-center gap-2 rounded-md px-2 py-1.5 text-left transition-colors hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <Avatar className="size-6">
                <AvatarFallback className="bg-chart-4/80 text-[10px] font-semibold text-foreground">
                  {owner.slice(0, 1).toUpperCase()}
                </AvatarFallback>
              </Avatar>
              <span className="truncate text-[13px] font-semibold">Demo User</span>
              <ChevronDown className="size-3.5 shrink-0 text-muted-foreground" aria-hidden="true" />
            </button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="start" className="w-56">
            <DropdownMenuLabel className="font-normal">
              <span className="block text-sm font-semibold">Demo User</span>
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

      {/* Views + Mail + Workspace */}
      <div className="-mx-1 flex min-h-0 flex-1 flex-col gap-3 overflow-auto px-1 py-1 scrollbar-soft">
        <MailNav folders={folders} onNavigate={onNavigate} />

        <nav aria-label="Workspace" className="space-y-0.5">
          <p className="px-2 pb-1 text-xs font-medium text-muted-foreground">Workspace</p>
          {MODULES.map(({ href, label, icon: Icon }) => {
            const active = pathname === href || pathname.startsWith(`${href}/`);
            return (
              <Link
                key={href}
                href={href}
                onClick={onNavigate}
                aria-current={active ? 'page' : undefined}
                className={cn(
                  'flex min-h-[32px] items-center gap-2.5 rounded-md px-2 py-1.5 text-[13px] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                  active
                    ? 'bg-sidebar-accent font-medium text-sidebar-accent-foreground'
                    : 'text-sidebar-foreground hover:bg-accent hover:text-accent-foreground',
                )}
              >
                <Icon className="size-[18px] shrink-0 text-muted-foreground" aria-hidden="true" />
                {label}
              </Link>
            );
          })}
        </nav>
      </div>

      {/* Footer */}
      <div className="mt-auto border-t border-sidebar-border pt-1">
        <Link href="/mail/settings" onClick={onNavigate} className={footItem}>
          <Settings className="size-[18px] text-muted-foreground" aria-hidden="true" />
          Settings
        </Link>
        <Link href="/mail/settings" onClick={onNavigate} className={footItem}>
          <LifeBuoy className="size-[18px] text-muted-foreground" aria-hidden="true" />
          Support &amp; feedback
        </Link>
        <span className={cn(footItem, 'cursor-default opacity-60 hover:bg-transparent')}>
          <Download className="size-[18px] text-muted-foreground" aria-hidden="true" />
          Get the desktop app
        </span>
      </div>
    </div>
  );
}
