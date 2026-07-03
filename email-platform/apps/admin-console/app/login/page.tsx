import { redirect } from 'next/navigation';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@email-platform/ui';
import { ShieldCheck } from 'lucide-react';
import { platform } from '@app/lib/platform';
import { getActor } from '@app/lib/session';
import { LoginForm } from './login-form';

export const dynamic = 'force-dynamic';

export default async function LoginPage() {
  if (!(await platform.identity.service.genesisCompleted())) redirect('/genesis');
  if (getActor()) redirect('/dashboard');

  return (
    <main
      id="main"
      className="relative flex min-h-screen flex-col items-center justify-center overflow-hidden px-4 py-12"
    >
      <div className="pointer-events-none absolute inset-0 -z-10 bg-aurora" aria-hidden="true" />
      <div
        className="pointer-events-none absolute inset-0 -z-10 opacity-50 bg-plus-grid [mask-image:radial-gradient(60%_60%_at_50%_40%,black,transparent)]"
        aria-hidden="true"
      />

      <div className="w-full max-w-md animate-pane-in">
        <div className="mb-8 flex flex-col items-center text-center">
          <span className="mb-4 flex size-14 items-center justify-center rounded-2xl bg-primary text-primary-foreground shadow-pill">
            <ShieldCheck className="size-7" aria-hidden="true" />
          </span>
          <h1 className="text-balance text-3xl font-bold tracking-tight">Admin Console</h1>
          <p className="mt-2 text-muted-foreground">Sign in to administer your organization.</p>
        </div>

        <Card className="border-border/70 shadow-card">
          <CardHeader>
            <CardTitle>Sign in</CardTitle>
            <CardDescription>
              Phishing-resistant 2-step verification is enforced for admins.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <LoginForm />
          </CardContent>
        </Card>
      </div>
    </main>
  );
}
