'use client';

import { useState, type ReactNode } from 'react';
import { Sheet, SheetContent, SheetHeader, SheetTitle } from '@email-platform/ui/sheet';
import { AdminSidebar } from '@app/components/admin-sidebar';
import { AdminTopbar } from '@app/components/admin-topbar';

/**
 * Responsive admin shell (Doc-2 UI-RWD-001, UI-IA-003): a persistent left rail on desktop that
 * collapses into a focus-trapped drawer on mobile, plus the top bar over the content area.
 */
export function AdminShell({ roles, children }: { roles: string[]; children: ReactNode }) {
  const [navOpen, setNavOpen] = useState(false);

  return (
    <div className="flex h-screen overflow-hidden bg-background text-foreground">
      <aside className="hidden w-[264px] shrink-0 border-r border-sidebar-border bg-sidebar md:block">
        <AdminSidebar roles={roles} />
      </aside>

      <Sheet open={navOpen} onOpenChange={setNavOpen}>
        <SheetContent side="left" className="w-[284px] bg-sidebar p-0">
          <SheetHeader className="sr-only">
            <SheetTitle>Navigation</SheetTitle>
          </SheetHeader>
          <AdminSidebar roles={roles} onNavigate={() => setNavOpen(false)} />
        </SheetContent>
      </Sheet>

      <div className="flex min-w-0 flex-1 flex-col">
        <AdminTopbar roles={roles} onMenu={() => setNavOpen(true)} />
        <main id="main" tabIndex={-1} className="min-h-0 flex-1 overflow-hidden outline-none">
          {children}
        </main>
      </div>
    </div>
  );
}
