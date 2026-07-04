import { redirect } from 'next/navigation';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@email-platform/ui';
import { ShieldAlert } from 'lucide-react';
import { getActor } from '@app/lib/session';
import { ChangePasswordForm } from './change-password-form';

export const dynamic = 'force-dynamic';

export default function ChangePasswordPage() {
  if (!getActor()) redirect('/login');
  return (
    <main
      id="main"
      className="relative flex min-h-screen flex-col items-center justify-center overflow-hidden px-4 py-12"
    >
      <div className="w-full max-w-md">
        <div className="mb-8 flex flex-col items-center text-center">
          <span className="mb-4 flex size-14 items-center justify-center rounded-2xl bg-primary text-primary-foreground shadow-pill">
            <ShieldAlert className="size-7" aria-hidden="true" />
          </span>
          <h1 className="text-balance text-3xl font-bold tracking-tight">Set a new password</h1>
          <p className="mt-2 text-muted-foreground">
            Your account uses a temporary password. Choose a new one to continue.
          </p>
        </div>

        <Card className="border-border/70 shadow-card">
          <CardHeader>
            <CardTitle>Change password</CardTitle>
            <CardDescription>Pick a password of at least 8 characters.</CardDescription>
          </CardHeader>
          <CardContent>
            <ChangePasswordForm />
          </CardContent>
        </Card>
      </div>
    </main>
  );
}
