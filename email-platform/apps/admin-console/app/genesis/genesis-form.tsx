'use client';

import { useFormState } from 'react-dom';
import { Input, Label, Checkbox } from '@email-platform/ui';
import { User, Mail, LifeBuoy, Lock } from 'lucide-react';
import { runGenesis } from '@app/lib/actions';
import { EMPTY_RESULT } from '@app/lib/action-types';
import { SubmitButton, FormStatus } from '@app/components/form';

export function GenesisForm() {
  const [state, formAction] = useFormState(runGenesis, EMPTY_RESULT);

  return (
    <form action={formAction} className="space-y-5" noValidate>
      <div className="space-y-2">
        <Label htmlFor="displayName">Your name</Label>
        <div className="relative">
          <User
            className="pointer-events-none absolute left-3.5 top-1/2 size-4 -translate-y-1/2 text-muted-foreground"
            aria-hidden="true"
          />
          <Input
            id="displayName"
            name="displayName"
            autoComplete="name"
            required
            className="h-11 pl-10"
          />
        </div>
      </div>

      <div className="space-y-2">
        <Label htmlFor="email">Admin email address</Label>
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
            aria-describedby="email-hint"
            required
            className="h-11 pl-10"
          />
        </div>
        <p id="email-hint" className="text-sm text-muted-foreground">
          This account becomes the root super-admin for the whole organization.
        </p>
      </div>

      <div className="space-y-2">
        <Label htmlFor="recoveryContact">Recovery / break-glass contact</Label>
        <div className="relative">
          <LifeBuoy
            className="pointer-events-none absolute left-3.5 top-1/2 size-4 -translate-y-1/2 text-muted-foreground"
            aria-hidden="true"
          />
          <Input
            id="recoveryContact"
            name="recoveryContact"
            type="email"
            autoComplete="email"
            required
            className="h-11 pl-10"
          />
        </div>
      </div>

      <div className="space-y-2">
        <Label htmlFor="password">Admin password</Label>
        <div className="relative">
          <Lock
            className="pointer-events-none absolute left-3.5 top-1/2 size-4 -translate-y-1/2 text-muted-foreground"
            aria-hidden="true"
          />
          <Input
            id="password"
            name="password"
            type="password"
            autoComplete="new-password"
            minLength={8}
            required
            className="h-11 pl-10"
          />
        </div>
        <p className="text-sm text-muted-foreground">At least 8 characters.</p>
      </div>

      <div className="flex items-start gap-3 rounded-xl border border-border bg-secondary/50 p-3.5">
        <Checkbox id="factor" name="factor" className="mt-0.5" />
        <Label htmlFor="factor" className="text-sm font-normal leading-snug">
          I have enrolled a phishing-resistant 2-step verification factor (security key / passkey).
          This is required before the super-admin can be activated.
        </Label>
      </div>

      <FormStatus result={state} />

      <SubmitButton size="lg" className="w-full">
        Create super-admin &amp; continue
      </SubmitButton>
    </form>
  );
}
