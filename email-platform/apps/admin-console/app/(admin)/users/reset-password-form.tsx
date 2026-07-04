'use client';

import { useFormState } from 'react-dom';
import { resetUserPassword } from '@app/lib/actions';
import { EMPTY_RESULT } from '@app/lib/action-types';
import { SubmitButton, FormStatus } from '@app/components/form';

interface ResetPasswordFormProps {
  userId: string;
  email: string;
}

/**
 * Per-row admin action: issue a fresh temporary password and force the user to change it again on
 * next login. The generated password is surfaced in the form status so the admin can hand it over.
 */
export function ResetPasswordForm({ userId, email }: ResetPasswordFormProps) {
  const [state, formAction] = useFormState(resetUserPassword, EMPTY_RESULT);
  return (
    <form action={formAction} className="space-y-2">
      <input type="hidden" name="userId" value={userId} />
      <input type="hidden" name="email" value={email} />
      <SubmitButton variant="outline" size="sm">
        Reset password
      </SubmitButton>
      <FormStatus result={state} />
    </form>
  );
}
