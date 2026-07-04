import { redirect } from 'next/navigation';
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  Logo,
} from '@email-platform/ui';
import { getActor } from '@app/lib/session';
import { LoginForm } from './login-form';

export const dynamic = 'force-dynamic';

export default function LoginPage() {
  if (getActor()) redirect('/mail');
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
          <Logo className="mb-5 h-8 w-auto text-foreground" />
          <h1 className="text-balance font-serif text-4xl font-normal tracking-tight">
            Welcome back
          </h1>
          <p className="mt-2 text-muted-foreground">Sign in to your workspace mailbox.</p>
        </div>

        <Card className="border-border/70 shadow-card">
          <CardHeader>
            <CardTitle>Sign in</CardTitle>
            <CardDescription>
              Use the email address provisioned by your administrator.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <LoginForm />
          </CardContent>
        </Card>

        <p className="mt-6 text-center text-xs text-muted-foreground">
          Protected by phishing-resistant 2-step verification.
        </p>
      </div>
    </main>
  );
}
