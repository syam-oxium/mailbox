'use client';

import { useFormState } from 'react-dom';
import { Input, Label } from '@email-platform/ui';
import { createOrganisation } from '@app/lib/actions';
import { EMPTY_RESULT } from '@app/lib/action-types';
import { SubmitButton, FormStatus } from '@app/components/form';

/**
 * Create an additional organisation (name + optional website). On success the server action
 * redirects straight into the new organisation's settings page.
 */
export function CreateOrganisationForm() {
  const [state, formAction] = useFormState(createOrganisation, EMPTY_RESULT);
  return (
    <form
      action={formAction}
      className="grid grid-cols-1 gap-4 sm:grid-cols-5 sm:items-end"
      noValidate
    >
      <div className="space-y-2 sm:col-span-2">
        <Label htmlFor="co-name">Organisation name</Label>
        <Input id="co-name" name="name" placeholder="Globex Corp." required />
      </div>
      <div className="space-y-2 sm:col-span-2">
        <Label htmlFor="co-website">Website</Label>
        <Input id="co-website" name="website" type="url" placeholder="globex.com" />
      </div>
      <div className="sm:col-span-1">
        <SubmitButton>Create organisation</SubmitButton>
      </div>
      <div className="sm:col-span-5">
        <FormStatus result={state} />
      </div>
    </form>
  );
}
