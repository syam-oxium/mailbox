'use client';

import { useFormState } from 'react-dom';
import { Input, Label } from '@email-platform/ui';
import { Lock } from 'lucide-react';
import { changePassword } from '@app/lib/actions';
import { EMPTY_RESULT } from '@app/lib/action-types';
import { SubmitButton, FormStatus } from '@app/components/form';

export function ChangePasswordForm() {
  const [state, formAction] = useFormState(changePassword, EMPTY_RESULT);
  return (
    <form action={formAction} className="space-y-5" noValidate>
      <div className="space-y-2">
        <Label htmlFor="cp-password">New password</Label>
        <div className="relative">
          <Lock
            className="pointer-events-none absolute left-3.5 top-1/2 size-4 -translate-y-1/2 text-muted-foreground"
            aria-hidden="true"
          />
          <Input
            id="cp-password"
            name="password"
            type="password"
            autoComplete="new-password"
            minLength={8}
            required
            className="h-11 pl-10"
          />
        </div>
      </div>
      <div className="space-y-2">
        <Label htmlFor="cp-confirm">Confirm new password</Label>
        <div className="relative">
          <Lock
            className="pointer-events-none absolute left-3.5 top-1/2 size-4 -translate-y-1/2 text-muted-foreground"
            aria-hidden="true"
          />
          <Input
            id="cp-confirm"
            name="confirm"
            type="password"
            autoComplete="new-password"
            minLength={8}
            required
            className="h-11 pl-10"
          />
        </div>
      </div>
      <FormStatus result={state} />
      <SubmitButton size="lg" className="w-full">
        Set new password
      </SubmitButton>
    </form>
  );
}
