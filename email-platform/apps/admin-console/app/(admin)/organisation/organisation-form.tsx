'use client';

import { useFormState } from 'react-dom';
import { Input, Label } from '@email-platform/ui';
import { updateOrg } from '@app/lib/actions';
import { EMPTY_RESULT } from '@app/lib/action-types';
import { SubmitButton, FormStatus } from '@app/components/form';

interface OrganisationFormProps {
  /** Which organisation these settings belong to — rides along as a hidden field. */
  orgId: string;
  /** Current organisation profile fields, pre-filled into the inputs. */
  name: string;
  website: string;
}

/** Edit one organisation's name + website. Persists through the updateOrg server action. */
export function OrganisationForm({ orgId, name, website }: OrganisationFormProps) {
  const [state, formAction] = useFormState(updateOrg, EMPTY_RESULT);
  return (
    <form action={formAction} className="space-y-4" noValidate>
      <input type="hidden" name="orgId" value={orgId} />
      <div className="space-y-2">
        <Label htmlFor="org-name">Organisation name</Label>
        <Input id="org-name" name="name" defaultValue={name} placeholder="Acme Inc." required />
      </div>
      <div className="space-y-2">
        <Label htmlFor="org-website">Website</Label>
        <Input
          id="org-website"
          name="website"
          type="url"
          defaultValue={website}
          placeholder="acme.com"
        />
      </div>
      <FormStatus result={state} />
      <SubmitButton>Save details</SubmitButton>
    </form>
  );
}
