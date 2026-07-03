import type { ReactNode } from 'react';
import { redirect } from 'next/navigation';
import { TooltipProvider } from '@email-platform/ui';
import { SYSTEM_FOLDERS } from '@email-platform/mailbox';
import { getActor } from '@app/lib/session';
import { platform, ensureSeeded } from '@app/lib/platform';
import { MailShell } from '@app/components/mail-shell';
import { ToastProvider } from '@app/components/toast';

export const dynamic = 'force-dynamic';

export default async function MailLayout({ children }: { children: ReactNode }) {
  if (!getActor()) redirect('/login');
  await ensureSeeded();

  const folders = await Promise.all(
    SYSTEM_FOLDERS.map(async (name) => {
      const threads = await platform.mailbox.listFolder(name);
      const unread = threads.filter((t) => t.unread).length;
      return { name, unread };
    }),
  );

  return (
    <TooltipProvider delayDuration={200}>
      <ToastProvider>
        <MailShell folders={folders} owner={platform.owner}>
          {children}
        </MailShell>
      </ToastProvider>
    </TooltipProvider>
  );
}
