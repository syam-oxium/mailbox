import { redirect } from 'next/navigation';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@email-platform/ui';
import { Sparkles } from 'lucide-react';
import { platform } from '@app/lib/platform';
import { GenesisForm } from './genesis-form';

export const dynamic = 'force-dynamic';

export default async function GenesisPage() {
  // The genesis flow is reachable only while no super-admin exists (Doc-2 UI-ADM-005).
  if (await platform.identity.service.genesisCompleted()) redirect('/login');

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

      <div className="w-full max-w-xl animate-pane-in">
        <div className="mb-8 flex flex-col items-center text-center">
          <span className="mb-4 flex size-14 items-center justify-center rounded-2xl bg-primary text-primary-foreground shadow-pill">
            <Sparkles className="size-7" aria-hidden="true" />
          </span>
          <p className="text-sm font-semibold uppercase tracking-wide text-muted-foreground">
            First-run setup
          </p>
          <h1 className="mt-2 text-balance text-3xl font-bold tracking-tight">
            Create your super-admin
          </h1>
          <p className="mt-2 text-muted-foreground">
            No accounts exist yet. The first secured administrator becomes the organization’s root
            of trust.
          </p>
        </div>

        <Card className="border-border/70 shadow-card">
          <CardHeader>
            <CardTitle>Genesis administrator</CardTitle>
            <CardDescription>
              Secured with a phishing-resistant factor. This flow disables itself afterwards.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <GenesisForm />
          </CardContent>
        </Card>
      </div>
    </main>
  );
}
