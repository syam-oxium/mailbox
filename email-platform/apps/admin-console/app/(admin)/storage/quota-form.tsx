'use client';

import { useFormState } from 'react-dom';
import { Input, Label } from '@email-platform/ui';
import { EMPTY_RESULT } from '@app/lib/action-types';
import { SubmitButton, FormStatus } from '@app/components/form';
import { setOrgStorageQuota } from './actions';

/**
 * Pin one organisation's quota (in GB) or clear the field and save to return it to the automatic
 * equal split of the pool. Raw byte math stays on the server; this form only speaks GB.
 */
export function QuotaForm({
  orgId,
  overrideGb,
}: {
  orgId: string;
  /** Current pinned quota in GB, or null when the org takes the equal split. */
  overrideGb: number | null;
}) {
  const [state, formAction] = useFormState(setOrgStorageQuota, EMPTY_RESULT);
  return (
    <form action={formAction} className="flex flex-wrap items-end gap-3" noValidate>
      <input type="hidden" name="orgId" value={orgId} />
      <div className="space-y-1.5">
        <Label htmlFor={`quota-${orgId}`} className="text-xs text-muted-foreground">
          Pinned quota (GB) — leave empty for the equal split
        </Label>
        <Input
          id={`quota-${orgId}`}
          name="quotaGb"
          type="number"
          min="0"
          step="0.1"
          defaultValue={overrideGb ?? ''}
          placeholder="Equal split"
          className="w-44"
        />
      </div>
      <SubmitButton size="sm" variant="outline">
        Save
      </SubmitButton>
      <div className="basis-full">
        <FormStatus result={state} />
      </div>
    </form>
  );
}
