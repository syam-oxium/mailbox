'use client';

import { Suspense, useCallback, useEffect, useMemo, useState, type ReactNode } from 'react';
import { usePathname } from 'next/navigation';
import { isSystemFolder } from '@app/lib/system-folders';
import { Sheet, SheetContent, SheetHeader, SheetTitle } from '@email-platform/ui/sheet';
import { AppRail } from '@app/components/app-rail';
import { AppSidebar } from '@app/components/app-sidebar';
import { AppTopbar } from '@app/components/app-topbar';
import { ComposeWindow } from '@app/components/compose-window';
import { SearchPalette } from '@app/components/search-palette';
import { ComposeContext, type ComposeInitial } from '@app/components/compose-context';
import { DesktopBridge } from '@app/components/desktop-bridge';
import type { WebmailIdentity } from '@app/lib/identity';
import type { ExternalAccountVM } from '@app/lib/external-mail-types';
import type { SignatureView } from '@app/components/signature-manager';
import { buildSignatureOptions, defaultSignatureSelection } from '@app/lib/signature-options';

/**
 * Responsive app shell (Doc-2 UI-RWD-001, UI-IA-003): persistent rail + mobile drawer + top bar, and
 * the bottom/right-docked compose window. Provides the compose context so any surface (sidebar,
 * `c` shortcut, a message's reply/forward) can open the composer, optionally prefilled.
 */
export function MailShell({
  folders,
  owner,
  identity,
  externalAccounts = [],
  signatures = [],
  defaultSignatureId = null,
  companySignatureHtml = '',
  children,
}: {
  folders: { name: string; unread: number }[];
  owner: string;
  /** The signed-in user's resolved profile + shared company documents (sidebar + composer). */
  identity: WebmailIdentity;
  /** Linked external email accounts for the sidebar's "Other accounts" section (SYS-EXT-001). */
  externalAccounts?: ExternalAccountVM[];
  /** The user's personal signatures, offered as switchable options in the composer picker. */
  signatures?: SignatureView[];
  /** The user's personal default signature id (if any). */
  defaultSignatureId?: string | null;
  /** Org signature template rendered for this user; empty when no company template is configured. */
  companySignatureHtml?: string;
  children: ReactNode;
}) {
  const pathname = usePathname();

  // The folder sidebar is Mail-only: it stays mounted on the mailbox folder/thread routes (and the
  // external-account inboxes, which are mail too) and hides on the other modules
  // (shared/calendar/contacts/chats/tasks/settings/support) so their content gets full width next
  // to the rail.
  const isMailRoute = useMemo(() => {
    const p = decodeURIComponent(pathname);
    if (p === '/mail' || p.startsWith('/mail/thread') || p.startsWith('/mail/accounts')) {
      return true;
    }
    return isSystemFolder(p.split('/')[2] ?? '');
  }, [pathname]);

  // Compact page title shown in the top bar for modules whose view has no in-page header (the chats
  // header was removed so the conversation area gets the full height).
  const topbarTitle = useMemo(
    () => (decodeURIComponent(pathname).startsWith('/mail/chats') ? 'Chats' : null),
    [pathname],
  );

  const [navOpen, setNavOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [composeOpen, setComposeOpen] = useState(false);
  const [composeInitial, setComposeInitial] = useState<ComposeInitial | undefined>();
  const [composeSeq, setComposeSeq] = useState(0);

  const openSearch = useCallback(() => {
    setNavOpen(false);
    setSearchOpen(true);
  }, []);

  // The switchable signature options for the composer picker (Company / personal / None) and the id
  // seeded into a NEW compose: personal default wins, else the company signature, else None.
  const signatureOptions = useMemo(
    () => buildSignatureOptions({ signatures, defaultSignatureId, companySignatureHtml }),
    [signatures, defaultSignatureId, companySignatureHtml],
  );
  const initialSignatureId = useMemo(
    () => defaultSignatureSelection({ signatures, defaultSignatureId, companySignatureHtml }),
    [signatures, defaultSignatureId, companySignatureHtml],
  );

  const openCompose = useCallback((initial?: ComposeInitial) => {
    // The composer owns fresh-compose signature seeding + the picker (see ComposeWindow); a body
    // supplied here (reply/forward) is caller-owned and passes through untouched.
    setComposeInitial(initial);
    setComposeSeq((s) => s + 1);
    setNavOpen(false);
    setComposeOpen(true);
  }, []);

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
        {/* Desktop app-switcher rail (leftmost, always visible on desktop). */}
        <div className="hidden md:block">
          <AppRail />
        </div>

        {/* Desktop folder sidebar — Mail-only; hidden on the other modules for full-width content. */}
        {isMailRoute && (
          <aside className="hidden w-[264px] shrink-0 border-r border-sidebar-border bg-sidebar md:block">
            <AppSidebar
              folders={folders}
              owner={owner}
              identity={identity}
              externalAccounts={externalAccounts}
              onCompose={() => openCompose()}
              onOpenSearch={openSearch}
            />
          </aside>
        )}

        {/* Mobile drawer: the module rail sits above the folder sidebar so every module stays reachable. */}
        <Sheet open={navOpen} onOpenChange={setNavOpen}>
          <SheetContent side="left" className="flex w-[340px] bg-sidebar p-0">
            <SheetHeader className="sr-only">
              <SheetTitle>Navigation</SheetTitle>
            </SheetHeader>
            <AppRail onNavigate={() => setNavOpen(false)} />
            <div className="min-w-0 flex-1">
              <AppSidebar
                folders={folders}
                owner={owner}
                identity={identity}
                externalAccounts={externalAccounts}
                onCompose={() => openCompose()}
                onOpenSearch={openSearch}
                onNavigate={() => setNavOpen(false)}
              />
            </div>
          </SheetContent>
        </Sheet>

        <div className="flex min-w-0 flex-1 flex-col">
          <AppTopbar onMenu={() => setNavOpen(true)} title={topbarTitle} />
          <main
            id="main"
            tabIndex={-1}
            /* `relative` contains absolutely positioned descendants (notably `sr-only`) so they
               cannot escape this clip and make the document itself scrollable. */
            className="relative min-h-0 flex-1 overflow-hidden outline-none"
          >
            {children}
          </main>
        </div>

        <ComposeWindow
          key={composeSeq}
          open={composeOpen}
          onOpenChange={setComposeOpen}
          from={owner}
          orgDocuments={identity.documents}
          initial={composeInitial}
          signatureOptions={signatureOptions}
          initialSignatureId={initialSignatureId}
        />

        <SearchPalette open={searchOpen} onOpenChange={setSearchOpen} />

        {/*
          Desktop shell integration: OS unread badge + `mailto:` deep links. Inert in a browser tab.
          Wrapped in Suspense because it reads the query string, which Next requires a boundary for.
        */}
        <Suspense fallback={null}>
          <DesktopBridge folders={folders} onCompose={openCompose} />
        </Suspense>
      </div>
    </ComposeContext.Provider>
  );
}
