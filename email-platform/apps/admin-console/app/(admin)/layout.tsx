import type { ReactNode } from 'react';
import { redirect } from 'next/navigation';
import { TooltipProvider } from '@email-platform/ui';
import { platform } from '@app/lib/platform';
import { getActor } from '@app/lib/session';
import { AdminShell } from '@app/components/admin-shell';

export const dynamic = 'force-dynamic';

export default async function AdminLayout({ children }: { children: ReactNode }) {
  const actor = getActor();
  if (!actor) redirect('/login');

  // Users provisioned/reset by an admin must set a fresh password before reaching the console.
  const users = await platform.identity.service.listUsers();
  const self = users.find((u) => u.email.toLowerCase() === actor.email.toLowerCase());
  if (self?.mustChangePassword === true) redirect('/change-password');

  return (
    <TooltipProvider delayDuration={200}>
      <AdminShell roles={actor.roles}>{children}</AdminShell>
    </TooltipProvider>
  );
}
