import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@email-platform/ui';
import { renderSignatureTemplate } from '@email-platform/identity-directory';
import { platform } from '@app/lib/platform';
import { resolveIdentity } from '@app/lib/identity';
import {
  toExternalAccountVM,
  toExternalOAuthProviderVM,
  toExternalProviderOptionVM,
} from '@app/lib/external-mail-vm';
import { SettingsForm } from './settings-form';
import { ExternalAccountsManager } from './external-accounts';
import { MailAppsPanel } from './mail-apps';
import { ThemeControls } from '@app/components/theme-controls';
import { FolderManager } from './folder-manager';
import { SignatureManager } from '@app/components/signature-manager';
import { NotificationCenter } from './notification-center';
import { PageShell } from '@app/components/page-shell';

export const dynamic = 'force-dynamic';

/** Human text for the `mailError` param the OAuth connect routes bounce back with. */
const MAIL_ERRORS: Record<string, string> = {
  declined: 'Connection cancelled — access was not granted.',
  not_configured: 'This provider is not set up on this deployment yet.',
  state_mismatch: 'The sign-in could not be verified. Please try again.',
  connect_failed: 'The provider signed you in but the mailbox could not be accessed.',
  unknown_provider: 'Unknown provider.',
};

export default async function SettingsPage({
  searchParams,
}: {
  searchParams: { mailConnected?: string; mailError?: string; mailErrorDetail?: string };
}) {
  const s = await platform.repo.getSettings();

  // External email accounts (SYS-EXT-001), mapped to client-safe VMs (never the service records —
  // those carry credentials and must not cross to the client). OAuth providers (Gmail/Outlook)
  // connect via their own sign-in page; the manual form only offers the password presets.
  const externalAccounts = (await platform.externalMail.listAccounts(platform.owner)).map(
    toExternalAccountVM,
  );
  const externalProviders = platform.externalMail
    .providers()
    .filter((p) => p.authMethod === 'password')
    .map(toExternalProviderOptionVM);
  const oauthProviders = platform.externalMail.oauthProviders().map(toExternalOAuthProviderVM);
  // `mailErrorDetail` is the provider's own diagnostic (e.g. Microsoft's AADSTS code) forwarded by
  // the callback — rendered as text (React-escaped), capped there to 260 chars.
  const mailNotice = searchParams.mailConnected
    ? { ok: true, message: `${searchParams.mailConnected} connected.` }
    : searchParams.mailError
      ? {
          ok: false,
          message: MAIL_ERRORS[searchParams.mailError] ?? 'Could not connect.',
          detail: searchParams.mailErrorDetail,
        }
      : null;

  // Mail-app (POP3/SMTP) access details. The advertised hostname is the deployment's mail host —
  // MAIL_CLIENT_HOSTNAME (set for webmail alongside the protocol daemon), with the MX host as a
  // fallback. Absent both (demo/local) the card renders its "not enabled" state.
  const mailAppsHost =
    process.env.MAIL_CLIENT_HOSTNAME?.trim() || process.env.MAIL_MX?.split(':')[0]?.trim() || null;
  const mailAppsVM = {
    host: mailAppsHost,
    username: platform.owner,
    popPort: 995,
    smtpPort: 587,
    smtpAltPort: 465,
  };

  // Render the org-wide signature template for THIS user (same as the composer does), so the
  // Signatures section can show the "Company signature" the composer seeds by default.
  const identity = await resolveIdentity(platform.owner);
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
    <PageShell
      title="Settings"
      description="Personalize your mailbox — signature, appearance, notifications, and labels."
    >
      <div className="space-y-5">
        <Card className="shadow-card">
          <CardHeader>
            <CardTitle>Signatures</CardTitle>
            <CardDescription>
              Create multiple signatures and associate them with sending addresses. Your default is
              added to new messages.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <SignatureManager
              signatures={s.signatures}
              defaultSignatureId={s.defaultSignatureId}
              companySignatureHtml={companySignatureHtml}
            />
          </CardContent>
        </Card>

        <Card className="shadow-card">
          <CardHeader>
            <CardTitle>Email accounts</CardTitle>
            <CardDescription>
              Connect your other email addresses and read and send their mail without leaving this
              mailbox. Gmail and Outlook connect with their own sign-in — no passwords to copy.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <ExternalAccountsManager
              accounts={externalAccounts}
              providers={externalProviders}
              oauthProviders={oauthProviders}
              notice={mailNotice}
            />
          </CardContent>
        </Card>

        <Card className="shadow-card">
          <CardHeader>
            <CardTitle>Use in other mail apps</CardTitle>
            <CardDescription>
              Get this mailbox on your phone or desktop mail app — Apple Mail, Outlook, Thunderbird,
              or anything that speaks POP3/SMTP.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <MailAppsPanel vm={mailAppsVM} />
          </CardContent>
        </Card>

        <Card className="shadow-card">
          <CardHeader>
            <CardTitle>Profile &amp; preferences</CardTitle>
            <CardDescription>
              Your theme preference, keyboard shortcuts, and vacation responder.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <SettingsForm
              theme={s.theme}
              keyboardShortcuts={s.keyboardShortcuts}
              vacationEnabled={s.vacation.enabled}
              vacationSubject={s.vacation.subject}
              vacationMessage={s.vacation.message}
            />
          </CardContent>
        </Card>

        <div className="grid gap-5 lg:grid-cols-2">
          <Card className="shadow-card">
            <CardHeader>
              <CardTitle>Appearance</CardTitle>
              <CardDescription>
                Theme and density apply instantly and persist on this device.
              </CardDescription>
            </CardHeader>
            <CardContent>
              <ThemeControls />
            </CardContent>
          </Card>

          <Card className="shadow-card">
            <CardContent className="pt-6">
              <NotificationCenter
                items={[
                  { id: 'n1', message: 'You were assigned a conversation', urgent: true, at: '' },
                  { id: 'n2', message: 'Weekly product newsletter', urgent: false, at: '' },
                ]}
              />
            </CardContent>
          </Card>
        </div>

        <Card className="shadow-card">
          <CardHeader>
            <CardTitle>Folders &amp; labels</CardTitle>
            <CardDescription>
              System folders are fixed; create and manage your own labels.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <FolderManager />
          </CardContent>
        </Card>
      </div>
    </PageShell>
  );
}
