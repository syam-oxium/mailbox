'use client';

import { useFormState } from 'react-dom';
import { Input, Label } from '@email-platform/ui';
import { Mail, Lock } from 'lucide-react';
import { login } from '@app/lib/actions';
import { EMPTY_RESULT } from '@app/lib/action-types';
import { SubmitButton, FormStatus } from '@app/components/form';

export function LoginForm() {
  const [state, formAction] = useFormState(login, EMPTY_RESULT);
  return (
    <form action={formAction} className="space-y-5" noValidate>
      <div className="space-y-2">
        <Label htmlFor="email">Email address</Label>
        <div className="relative">
          <Mail
            className="pointer-events-none absolute left-3.5 top-1/2 size-4 -translate-y-1/2 text-muted-foreground"
            aria-hidden="true"
          />
          <Input
            id="email"
            name="email"
            type="email"
            autoComplete="email"
            placeholder="you@company.com"
            required
            className="h-11 pl-10"
          />
        </div>
      </div>
      <div className="space-y-2">
        <Label htmlFor="password">Password</Label>
        <div className="relative">
          <Lock
            className="pointer-events-none absolute left-3.5 top-1/2 size-4 -translate-y-1/2 text-muted-foreground"
            aria-hidden="true"
          />
          <Input
            id="password"
            name="password"
            type="password"
            autoComplete="current-password"
            required
            className="h-11 pl-10"
          />
        </div>
      </div>
      <FormStatus result={state} />
      <SubmitButton size="lg" className="w-full">
        Sign in
      </SubmitButton>
    </form>
  );
}
