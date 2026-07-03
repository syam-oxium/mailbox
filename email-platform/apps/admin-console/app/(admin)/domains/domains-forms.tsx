'use client';

import { useFormState } from 'react-dom';
import { Input, Label } from '@email-platform/ui';
import { startDomainVerification, checkDomain } from '@app/lib/actions';
import { EMPTY_RESULT } from '@app/lib/action-types';
import { SubmitButton, FormStatus } from '@app/components/form';

export function StartVerificationForm() {
  const [state, formAction] = useFormState(startDomainVerification, EMPTY_RESULT);
  return (
    <form action={formAction} className="space-y-4" noValidate>
      <div className="space-y-2">
        <Label htmlFor="domain">Domain to verify</Label>
        <Input id="domain" name="domain" placeholder="acme.com" required />
      </div>
      <FormStatus result={state} />
      <SubmitButton>Generate verification token</SubmitButton>
    </form>
  );
}

export function CheckVerificationForm({ domain }: { domain: string }) {
  const [state, formAction] = useFormState(checkDomain, EMPTY_RESULT);
  return (
    <form action={formAction} className="flex flex-wrap items-center gap-3">
      <input type="hidden" name="domain" value={domain} />
      <SubmitButton variant="outline" size="sm">
        Re-check records
      </SubmitButton>
      <span aria-live="polite" role="status" className="text-sm text-muted-foreground">
        {state.message}
      </span>
    </form>
  );
}
