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
import { ShieldCheck, ChevronsUpDown, LogOut, LifeBuoy } from 'lucide-react';
import { logout } from '@app/lib/actions';
import { AdminNav } from '@app/components/admin-nav';

function roleLabel(roles: string[]): string {
  if (roles.length === 0) return 'Administrator';
  return roles.map((r) => r.replace(/_/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase())).join(', ');
}

/**
 * Admin left rail: brand, primary nav, and the signed-in identity / sign-out menu. Shared by the
 * desktop rail and the mobile drawer.
 */
export function AdminSidebar({ roles, onNavigate }: { roles: string[]; onNavigate?: () => void }) {
  return (
    <div className="flex h-full flex-col gap-4 p-3">
      <div className="flex items-center gap-2.5 px-2 pt-1.5">
        <span className="flex size-9 items-center justify-center rounded-xl bg-primary text-primary-foreground shadow-pill">
          <ShieldCheck className="size-5" aria-hidden="true" />
        </span>
        <div className="leading-tight">
          <p className="text-sm font-bold tracking-tight">Admin Console</p>
          <p className="text-[11px] text-muted-foreground">Email Platform</p>
        </div>
      </div>

      <div className="flex-1 overflow-auto scrollbar-soft">
        <AdminNav onNavigate={onNavigate} />
      </div>

      <div className="mt-auto">
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <button
              type="button"
              className="flex w-full items-center gap-3 rounded-xl border border-transparent px-2 py-2 text-left transition-colors hover:border-border hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <Avatar className="size-9 border border-border">
                <AvatarFallback className="bg-highlight text-highlight-foreground text-xs font-semibold">
                  AD
                </AvatarFallback>
              </Avatar>
              <span className="min-w-0 flex-1">
                <span className="block truncate text-sm font-semibold">Signed in</span>
                <span className="block truncate text-xs text-muted-foreground">
                  {roleLabel(roles)}
                </span>
              </span>
              <ChevronsUpDown
                className="size-4 shrink-0 text-muted-foreground"
                aria-hidden="true"
              />
            </button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="start" side="top" className="w-56">
            <DropdownMenuLabel className="font-normal">
              <span className="block text-sm font-semibold">Signed in as</span>
              <span className="block truncate text-xs text-muted-foreground">
                {roleLabel(roles)}
              </span>
            </DropdownMenuLabel>
            <DropdownMenuSeparator />
            <DropdownMenuItem asChild>
              <Link href="/help" onClick={onNavigate} className="gap-2">
                <LifeBuoy className="size-4" aria-hidden="true" />
                Help &amp; shortcuts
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
      </div>
    </div>
  );
}
