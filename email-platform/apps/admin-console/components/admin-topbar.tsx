'use client';

import Link from 'next/link';
import { Button } from '@email-platform/ui';
import { Menu, LifeBuoy } from 'lucide-react';
import { ThemeToggle } from '@app/components/theme-toggle';

/**
 * Top bar over the admin content area: mobile nav trigger, the signed-in role context, and the
 * appearance + help affordances (Doc-2 UI-SHELL).
 */
export function AdminTopbar({ roles, onMenu }: { roles: string[]; onMenu: () => void }) {
  const roleText =
    roles.length === 0 ? 'Administrator' : roles.map((r) => r.replace(/_/g, ' ')).join(', ');

  return (
    <header className="flex h-16 shrink-0 items-center gap-2 border-b border-border bg-background/80 px-3 backdrop-blur md:px-4">
      <Button
        variant="ghost"
        size="icon-sm"
        className="md:hidden"
        aria-label="Open navigation"
        onClick={onMenu}
      >
        <Menu className="size-5" aria-hidden="true" />
      </Button>

      <p className="ml-1 truncate text-sm text-muted-foreground">
        Signed in as <span className="font-semibold capitalize text-foreground">{roleText}</span>
      </p>

      <div className="ml-auto flex items-center gap-1">
        <Button
          asChild
          variant="ghost"
          size="icon-sm"
          aria-label="Help and shortcuts"
          className="text-muted-foreground hover:text-foreground"
        >
          <Link href="/help">
            <LifeBuoy className="size-4" aria-hidden="true" />
          </Link>
        </Button>
        <ThemeToggle />
      </div>
    </header>
  );
}
