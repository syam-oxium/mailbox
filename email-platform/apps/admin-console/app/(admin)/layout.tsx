import type { ReactNode } from 'react';
import { redirect } from 'next/navigation';
import { TooltipProvider } from '@email-platform/ui';
import { getActor } from '@app/lib/session';
import { AdminShell } from '@app/components/admin-shell';

export const dynamic = 'force-dynamic';

export default function AdminLayout({ children }: { children: ReactNode }) {
  const actor = getActor();
  if (!actor) redirect('/login');

  return (
    <TooltipProvider delayDuration={200}>
      <AdminShell roles={actor.roles}>{children}</AdminShell>
    </TooltipProvider>
  );
}
