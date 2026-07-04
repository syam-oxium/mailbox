import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@email-platform/ui';
import { platform } from '@app/lib/platform';
import { SettingsForm } from './settings-form';
import { ThemeControls } from '@app/components/theme-controls';
import { FolderManager } from '@app/components/folder-manager';
import { SignatureManager } from '@app/components/signature-manager';
import { NotificationCenter } from '@app/components/notification-center';
import { PageShell } from '@app/components/page-shell';

export const dynamic = 'force-dynamic';

export default async function SettingsPage() {
  const s = await platform.repo.getSettings();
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
            <SignatureManager signatures={s.signatures} defaultSignatureId={s.defaultSignatureId} />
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
