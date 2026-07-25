'use client';

import { useFormState } from 'react-dom';
import { Trash2 } from 'lucide-react';
import { deleteOrganisation } from '@app/lib/actions';
import { EMPTY_RESULT } from '@app/lib/action-types';
import { SubmitButton, FormStatus } from '@app/components/form';

interface DeleteOrganisationFormProps {
  orgId: string;
  /** Display name used in the confirmation prompt. */
  orgLabel: string;
  /** Domains still assigned to this organisation — deletion is blocked until they are moved. */
  domainCount: number;
}

/**
 * Danger-zone delete for a (non-default) organisation. The service refuses to delete an
 * organisation that still has domains assigned, so when domains remain we explain that instead of
 * offering a button that can only fail. A native confirm guards the irreversible submit.
 */
export function DeleteOrganisationForm({
  orgId,
  orgLabel,
  domainCount,
}: DeleteOrganisationFormProps) {
  const [state, formAction] = useFormState(deleteOrganisation, EMPTY_RESULT);

  if (domainCount > 0) {
    return (
      <p className="text-sm text-muted-foreground">
        This organisation still has {domainCount} {domainCount === 1 ? 'domain' : 'domains'}{' '}
        assigned. Move {domainCount === 1 ? 'it' : 'them'} to another organisation on the Domains
        page before deleting.
      </p>
    );
  }

  return (
    <form
      action={formAction}
      onSubmit={(e) => {
        if (!window.confirm(`Delete "${orgLabel}"? Its settings and documents are removed.`)) {
          e.preventDefault();
        }
      }}
      className="space-y-3"
      noValidate
    >
      <input type="hidden" name="orgId" value={orgId} />
      <p className="text-sm text-muted-foreground">
        Deleting removes this organisation&rsquo;s settings, signature template, and uploaded
        documents. This cannot be undone.
      </p>
      <FormStatus result={state} />
      <SubmitButton variant="destructive">
        <Trash2 className="size-4" aria-hidden="true" /> Delete organisation
      </SubmitButton>
    </form>
  );
}
