'use client';

import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react';
import { Sheet, SheetContent, SheetHeader, SheetTitle } from '@email-platform/ui/sheet';
import { AppSidebar } from '@app/components/app-sidebar';
import { AppTopbar } from '@app/components/app-topbar';
import { ComposeWindow } from '@app/components/compose-window';
import { SearchPalette } from '@app/components/search-palette';
import { ComposeContext, type ComposeInitial } from '@app/components/compose-context';

/**
 * Responsive app shell (Doc-2 UI-RWD-001, UI-IA-003): persistent rail + mobile drawer + top bar, and
 * the bottom/right-docked compose window. Provides the compose context so any surface (sidebar,
 * `c` shortcut, a message's reply/forward) can open the composer, optionally prefilled.
 */
export function MailShell({
  folders,
  owner,
  defaultSignatureHtml = '',
  children,
}: {
  folders: { name: string; unread: number }[];
  owner: string;
  /** Resolved signature HTML seeded into a NEW compose (SYS-MBX-007); empty when none configured. */
  defaultSignatureHtml?: string;
  children: ReactNode;
}) {
  const [navOpen, setNavOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [composeOpen, setComposeOpen] = useState(false);
  const [composeInitial, setComposeInitial] = useState<ComposeInitial | undefined>();
  const [composeSeq, setComposeSeq] = useState(0);

  const openSearch = useCallback(() => {
    setNavOpen(false);
    setSearchOpen(true);
  }, []);

  const openCompose = useCallback(
    (initial?: ComposeInitial) => {
      // For a fresh compose (no reply/forward body supplied) seed the default signature below an
      // empty paragraph so the editor opens WYSIWYG with it. Reply/forward callers own their body
      // (the signature is appended after the quoted block there), so we don't overwrite it.
      const seeded: ComposeInitial | undefined =
        initial?.body === undefined && defaultSignatureHtml
          ? { ...(initial ?? {}), body: `<p><br></p>${defaultSignatureHtml}` }
          : initial;
      setComposeInitial(seeded);
      setComposeSeq((s) => s + 1);
      setNavOpen(false);
      setComposeOpen(true);
    },
    [defaultSignatureHtml],
  );

  const composeApi = useMemo(() => ({ open: openCompose }), [openCompose]);

  // Keyboard: ⌘K/Ctrl+K opens search anywhere; "c" composes (Doc-2 UI-XUX-001), ignored while typing.
  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if ((e.metaKey || e.ctrlKey) && (e.key === 'k' || e.key === 'K')) {
        e.preventDefault();
        openSearch();
        return;
      }
      const t = e.target as HTMLElement | null;
      const typing =
        t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.isContentEditable);
      if (!typing && !e.metaKey && !e.ctrlKey && !e.altKey && (e.key === 'c' || e.key === 'C')) {
        e.preventDefault();
        openCompose();
      }
    }
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [openCompose, openSearch]);

  return (
    <ComposeContext.Provider value={composeApi}>
      <div className="flex h-screen overflow-hidden bg-background text-foreground">
        {/* Desktop rail */}
        <aside className="hidden w-[264px] shrink-0 border-r border-sidebar-border bg-sidebar md:block">
          <AppSidebar
            folders={folders}
            owner={owner}
            onCompose={() => openCompose()}
            onOpenSearch={openSearch}
          />
        </aside>

        {/* Mobile drawer */}
        <Sheet open={navOpen} onOpenChange={setNavOpen}>
          <SheetContent side="left" className="w-[284px] bg-sidebar p-0">
            <SheetHeader className="sr-only">
              <SheetTitle>Navigation</SheetTitle>
            </SheetHeader>
            <AppSidebar
              folders={folders}
              owner={owner}
              onCompose={() => openCompose()}
              onOpenSearch={openSearch}
              onNavigate={() => setNavOpen(false)}
            />
          </SheetContent>
        </Sheet>

        <div className="flex min-w-0 flex-1 flex-col">
          <AppTopbar onMenu={() => setNavOpen(true)} />
          <main id="main" tabIndex={-1} className="min-h-0 flex-1 overflow-hidden outline-none">
            {children}
          </main>
        </div>

        <ComposeWindow
          key={composeSeq}
          open={composeOpen}
          onOpenChange={setComposeOpen}
          from={owner}
          initial={composeInitial}
        />

        <SearchPalette open={searchOpen} onOpenChange={setSearchOpen} />
      </div>
    </ComposeContext.Provider>
  );
}
