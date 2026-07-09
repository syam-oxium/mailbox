'use client';

import { useEffect } from 'react';
import { Button, LogoMark } from '@email-platform/ui';
import { Menu } from 'lucide-react';
import { KeyboardShortcuts } from '@app/components/keyboard-shortcuts';
import { ThemeToggle } from '@app/components/theme-toggle';

/**
 * Slim top bar (Notion keeps chrome minimal — search + account live in the rail). Holds the mobile
 * nav trigger and the appearance + shortcut affordances. "/" focuses the rail search.
 */
export function AppTopbar({ onMenu, title }: { onMenu: () => void; title?: string | null }) {
  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      const t = e.target as HTMLElement | null;
      const typing =
        t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.isContentEditable);
      if (!typing && e.key === '/') {
        e.preventDefault();
        (document.getElementById('sidebar-search') as HTMLInputElement | null)?.focus();
      }
    }
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  return (
    <header className="flex h-11 shrink-0 items-center gap-1 border-b border-border bg-background px-2 md:px-3">
      <Button
        variant="ghost"
        size="icon-sm"
        className="md:hidden"
        aria-label="Open navigation"
        onClick={onMenu}
      >
        <Menu className="size-5" aria-hidden="true" />
      </Button>
      {title ? (
        <h1 className="min-w-0 truncate px-1.5 font-serif text-[0.95rem] font-normal leading-none tracking-tight md:px-2">
          {title}
        </h1>
      ) : null}
      <div className="ml-auto flex items-center gap-1">
        {/* Compact brand mark — moved here from the sidebar's top-left. */}
        <LogoMark className="h-5 w-auto" aria-label="Threadmail" />
        <span aria-hidden="true" className="mx-0.5 h-5 w-px bg-border" />
        <KeyboardShortcuts />
        <ThemeToggle />
      </div>
    </header>
  );
}
