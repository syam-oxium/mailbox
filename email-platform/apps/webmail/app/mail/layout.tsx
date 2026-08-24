import type { ReactNode } from 'react';
import { redirect } from 'next/navigation';
import { TooltipProvider } from '@email-platform/ui';
import { SYSTEM_FOLDERS } from '@email-platform/mailbox';
import { renderSignatureTemplate } from '@email-platform/identity-directory';
import { getActor } from '@app/lib/session';
import { platform, ensureSeeded } from '@app/lib/platform';
import { resolveIdentity } from '@app/lib/identity';
import { toExternalAccountVM } from '@app/lib/external-mail-vm';
import { MailShell } from '@app/components/mail-shell';
import { ToastProvider } from '@app/components/toast';
import { NotificationRuntime } from '@app/app/mail/notifications/notification-runtime';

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

  // Linked external email accounts (SYS-EXT-001) for the sidebar's "Other accounts" section,
  // mapped to client-safe VMs.
  const externalAccounts = (await platform.externalMail.listAccounts(actor.email)).map(
    toExternalAccountVM,
  );

  // Load the user's personal signatures + default once, server-side, so a NEW compose can seed the
  // selected one into the editor for WYSIWYG and offer the picker. Bodies are sanitized on save;
  // sanitize-on-send is the canonical guarantee for the outgoing body.
  const settings = await platform.repo.getSettings();

  // Resolve the signed-in user's real profile (name, designation, org) + shared company documents
  // from the identity store, so the sidebar shows who they are and the composer can attach org docs.
  const identity = await resolveIdentity(platform.owner);

  // Browser notifications (CAP-NTF): may we show the "turn these on?" prompt this login? False only
  // once the account has answered "Don't ask again" — the client additionally requires the browser
  // permission to still be undecided, so an already-granted user is never prompted.
  const mayPromptNotifications = await platform.notifications.shouldPrompt(
    actor.email,
    actor.issuedAt,
  );

  // Render the org-wide signature template for THIS user (name/email/designation/org/website), so the
  // composer can offer it as a per-user "Company signature". Empty when no template is configured.
  const companySignatureHtml = identity.orgSignatureTemplate
    ? renderSignatureTemplate(identity.orgSignatureTemplate, {
        name: identity.name,
        email: identity.email,
        designation: identity.designation,
        organization: identity.orgName,
        website: identity.orgWebsite,
      })
    : '';

  return (
    <TooltipProvider delayDuration={200}>
      <ToastProvider>
        <MailShell
          folders={folders}
          owner={platform.owner}
          identity={identity}
          externalAccounts={externalAccounts}
          signatures={settings.signatures}
          defaultSignatureId={settings.defaultSignatureId}
          companySignatureHtml={companySignatureHtml}
        >
          {children}
        </MailShell>
        <NotificationRuntime mayPrompt={mayPromptNotifications} />
      </ToastProvider>
    </TooltipProvider>
  );
}
