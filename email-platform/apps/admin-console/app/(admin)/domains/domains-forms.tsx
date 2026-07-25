'use client';

import { useFormState } from 'react-dom';
import { Input, Label } from '@email-platform/ui';
import { startDomainVerification, checkDomain, moveDomain } from '@app/lib/actions';
import { EMPTY_RESULT } from '@app/lib/action-types';
import { SubmitButton, FormStatus } from '@app/components/form';

/** One organisation the domain can be assigned to (label resolved server-side). */
export interface OrganisationOption {
  id: string;
  label: string;
}

const SELECT_CLASS =
  'h-11 w-full rounded-[12px] border border-input bg-card px-3 text-sm shadow-soft focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-1';

export function StartVerificationForm({ organisations }: { organisations: OrganisationOption[] }) {
  const [state, formAction] = useFormState(startDomainVerification, EMPTY_RESULT);
  return (
    <form action={formAction} className="space-y-4" noValidate>
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <div className="space-y-2">
          <Label htmlFor="domain">Domain to verify</Label>
          <Input id="domain" name="domain" placeholder="acme.com" required />
        </div>
        <div className="space-y-2">
          <Label htmlFor="domain-org">Organisation</Label>
          <select id="domain-org" name="orgId" className={SELECT_CLASS} required>
            {organisations.map((org) => (
              <option key={org.id} value={org.id}>
                {org.label}
              </option>
            ))}
          </select>
        </div>
      </div>
      <FormStatus result={state} />
      <SubmitButton>Generate verification token</SubmitButton>
    </form>
  );
}

interface MoveDomainFormProps {
  domain: string;
  organisations: OrganisationOption[];
  /** The organisation the domain currently belongs to (pre-selected in the picker). */
  currentOrgId: string;
}

/** Reassign a registered domain to another organisation. */
export function MoveDomainForm({ domain, organisations, currentOrgId }: MoveDomainFormProps) {
  const [state, formAction] = useFormState(moveDomain, EMPTY_RESULT);
  const selectId = `move-org-${domain}`;
  return (
    <form action={formAction} className="flex flex-wrap items-end gap-3" noValidate>
      <input type="hidden" name="domain" value={domain} />
      <div className="min-w-56 space-y-2">
        <Label htmlFor={selectId}>Organisation</Label>
        <select
          id={selectId}
          name="orgId"
          className={SELECT_CLASS}
          defaultValue={currentOrgId}
          required
        >
          {organisations.map((org) => (
            <option key={org.id} value={org.id}>
              {org.label}
            </option>
          ))}
        </select>
      </div>
      <SubmitButton variant="outline" size="sm">
        Move
      </SubmitButton>
      {/* Full-width status row: errors must read as errors, not as muted success text. */}
      <div className="w-full">
        <FormStatus result={state} />
      </div>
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
