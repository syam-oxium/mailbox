import type { ReactNode } from 'react';
import { redirect } from 'next/navigation';
import { TooltipProvider } from '@email-platform/ui';
import { SYSTEM_FOLDERS, resolveSignature } from '@email-platform/mailbox';
import { getActor } from '@app/lib/session';
import { platform, ensureSeeded } from '@app/lib/platform';
import { MailShell } from '@app/components/mail-shell';
import { ToastProvider } from '@app/components/toast';

export const dynamic = 'force-dynamic';

export default async function MailLayout({ children }: { children: ReactNode }) {
  const actor = getActor();
  if (!actor) redirect('/login');
  await ensureSeeded();

  // Provisioned/reset accounts must set a fresh password before reaching the mailbox.
  const users = await platform.identity.service.listUsers();
  const self = users.find((u) => u.email.toLowerCase() === actor.email.toLowerCase());
  if (self?.mustChangePassword === true) redirect('/change-password');

  const folders = await Promise.all(
    SYSTEM_FOLDERS.map(async (name) => {
      const threads = await platform.mailbox.listFolder(name);
      const unread = threads.filter((t) => t.unread).length;
      return { name, unread };
    }),
  );

  // Resolve the user's default (or from-matched) signature once, server-side, so a NEW compose can
  // seed it into the editor for WYSIWYG. It is already sanitized on save; sanitize-on-send is the
  // canonical guarantee for the outgoing body.
  const settings = await platform.repo.getSettings();
  const defaultSignatureHtml = resolveSignature(settings, platform.owner)?.html ?? '';

  return (
    <TooltipProvider delayDuration={200}>
      <ToastProvider>
        <MailShell
          folders={folders}
          owner={platform.owner}
          defaultSignatureHtml={defaultSignatureHtml}
        >
          {children}
        </MailShell>
      </ToastProvider>
    </TooltipProvider>
  );
}
